from datetime import date, datetime, timedelta
from decimal import Decimal
from typing import Annotated, Literal

from pydantic import BaseModel, Field, field_validator, model_validator

from app.core import gstin as gst
from app.core.clock import today
from app.models import grades
from app.models.enums import (
    EntrySource,
    EntryStatus,
    EntryType,
    Grade,
    PurchaseOrigin,
    WastageType,
)

# Limits match the database columns (see models/entries.py), so nothing is silently rounded.
Kg = Annotated[Decimal, Field(gt=0, le=10_000_000, max_digits=14, decimal_places=3)]
KgOrZero = Annotated[Decimal, Field(ge=0, le=10_000_000, max_digits=14, decimal_places=3)]
# A quantity in the item's own unit: kg, or litres for oil.
Qty = Kg
QtyOrZero = KgOrZero
Rate = Annotated[Decimal, Field(ge=0, le=1_000_000, max_digits=12, decimal_places=4)]
Money = Annotated[Decimal, Field(ge=0, le=100_000_000_000, max_digits=16, decimal_places=2)]
# A price in the supplier's currency, per kg: $105 a tonne is 0.105 a kg.
# Rupees for one unit of the currency, e.g. 94.1 for a dollar.
FxRate = Annotated[Decimal, Field(gt=0, le=100_000, max_digits=12, decimal_places=4)]
Text = Annotated[str, Field(max_length=2000)]
# Any catalogue item key. Which ones a purchase or sale may carry depends on its grade and the
# company's items, checked by the service (models/grades.py).
Item = Annotated[str, Field(min_length=1, max_length=20)]

Action = Literal["approve", "request_change", "verify", "reject"]
EARLIEST_DATE = date(2000, 1, 1)


# ---------------------------------------------------------------------------
# Input
# ---------------------------------------------------------------------------


class EntryInput(BaseModel):
    entry_date: date
    notes: Text = ""

    @field_validator("entry_date")
    @classmethod
    def _sensible_date(cls, value: date) -> date:
        # One day of slack for people entering near midnight in another time zone.
        if value > today() + timedelta(days=1):
            raise ValueError("the date cannot be in the future")
        if value < EARLIEST_DATE:
            raise ValueError("the date is too far in the past")
        return value

    @field_validator("notes")
    @classmethod
    def _strip_notes(cls, value: str) -> str:
        return value.strip()


class _Invoice(BaseModel):
    invoice_no: str = Field(min_length=1, max_length=50)

    @field_validator("invoice_no")
    @classmethod
    def _clean_invoice(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("enter the bill / invoice number")
        return value


class _BillGstins(BaseModel):
    """GST numbers on the bill. With an uploaded bill: as read, or as the person typed them when
    read wrong (a correction is logged). Typed in by hand: both must match the registered ones."""

    bill_company_gstin: str | None = Field(default=None, max_length=20)
    bill_party_gstin: str | None = Field(default=None, max_length=20)

    @field_validator("bill_company_gstin", "bill_party_gstin")
    @classmethod
    def _gstin(cls, value: str | None) -> str | None:
        return gst.tidy(value)


class _Import(BaseModel):
    """An import, as on its Bill of Entry: the invoice value in the supplier's currency and the
    total assessable value in rupees, which is the purchase amount. A domestic purchase leaves
    all of this out and gives its rupee rate."""

    origin: PurchaseOrigin = PurchaseOrigin.DOMESTIC
    currency: str = Field(default="INR", pattern=r"^[A-Z]{3}$")
    foreign_amount: Money | None = None  # INV. AMT, in `currency`
    assessable_value: Money | None = None  # TOT.ASS VAL, in rupees
    fx_rate: FxRate | None = None  # for reference only
    customs_duty: Money | None = None
    be_no: str | None = Field(default=None, max_length=30)
    be_date: date | None = None
    mawb_no: str | None = Field(default=None, max_length=30)

    @field_validator("currency", mode="before")
    @classmethod
    def _upper(cls, value: object) -> object:
        return value.strip().upper() if isinstance(value, str) else value

    @field_validator("be_no", "mawb_no")
    @classmethod
    def _clean_be(cls, value: str | None) -> str | None:
        return value.strip() or None if value else None


class PurchaseInput(EntryInput, _Invoice, _BillGstins, _Import):
    supplier_id: int = Field(gt=0)
    # A: tyres for production (the default), B: tyres to re-sell, C: invoice only.
    # Which items a grade may carry depends on the company type: checked in entry_service.
    grade: Grade = Grade.A
    material: Item
    qty: Qty
    # Per unit of the item, in rupees. Left out on an import: assessable value over the weight.
    rate: Rate | None = None
    source: EntrySource = EntrySource.MANUAL
    # The uploaded bill this was read from (POST /companies/{id}/documents).
    document_id: int | None = Field(default=None, gt=0)
    # The supplier's open debit notes settled on this bill.
    debit_note_ids: list[Annotated[int, Field(gt=0)]] = Field(default=[], max_length=50)
    # Vehicles the goods came in, e.g. TN38AB1234. At least one is required.
    vehicle_nos: list[Annotated[str, Field(max_length=20)]] = Field(min_length=1, max_length=20)

    @field_validator("debit_note_ids")
    @classmethod
    def _unique_notes(cls, value: list[int]) -> list[int]:
        return list(dict.fromkeys(value))

    @field_validator("vehicle_nos")
    @classmethod
    def _clean_vehicles(cls, value: list[str]) -> list[str]:
        # "tn 38 ab 1234" and "TN38AB1234" are the same vehicle.
        cleaned = ("".join(v.split()).upper() for v in value)
        vehicles = list(dict.fromkeys(v for v in cleaned if v))
        if not vehicles:
            raise ValueError("enter the vehicle number")
        return vehicles

    @model_validator(mode="after")
    def _priced(self) -> "PurchaseInput":
        if self.origin == PurchaseOrigin.DOMESTIC:
            if self.rate is None:
                raise ValueError("enter the rate")
            self.currency = "INR"
            self.foreign_amount = self.assessable_value = self.fx_rate = self.customs_duty = None
            self.be_no = self.be_date = self.mawb_no = None
            return self
        if self.currency == "INR":
            raise ValueError("choose the currency of the import bill")
        if not self.foreign_amount:
            raise ValueError("enter the invoice amount in the bill's currency")
        if not self.assessable_value:
            raise ValueError("enter the total assessable value in rupees")
        if not self.be_no:
            raise ValueError("enter the Bill of Entry number")
        if not self.mawb_no:
            raise ValueError("enter the MAWB number")
        self.rate = (self.assessable_value / self.qty).quantize(Decimal("0.0001"))
        return self


class PurchaseLinesInput(BaseModel):
    """One supplier bill with goods of more than one grade (e.g. an import with Grade A and
    Grade C containers): an entry per grade, all saved together."""

    lines: list[PurchaseInput] = Field(min_length=1, max_length=len(Grade))

    @model_validator(mode="after")
    def _one_bill(self) -> "PurchaseLinesInput":
        first = self.lines[0]
        for line in self.lines[1:]:
            same = (
                line.supplier_id == first.supplier_id
                and line.invoice_no.upper() == first.invoice_no.upper()
                and line.entry_date == first.entry_date
                and line.origin == first.origin
            )
            if not same:
                raise ValueError("all lines must be from the same bill")
        if len({line.grade for line in self.lines}) != len(self.lines):
            raise ValueError("each grade can come only once on a bill")
        if len(self.lines) > 1 and first.origin != PurchaseOrigin.IMPORT:
            raise ValueError("only an import bill can have more than one grade")
        return self


class SaleInput(EntryInput, _Invoice, _BillGstins):
    buyer_id: int = Field(gt=0)
    # Left out: A for a product, B for tyres. Grade C must be chosen.
    grade: Grade | None = None
    product: Item
    qty: Qty
    rate: Rate  # per unit of the item
    source: EntrySource = EntrySource.MANUAL
    document_id: int | None = Field(default=None, gt=0)

    @model_validator(mode="after")
    def _default_grade(self) -> "SaleInput":
        if self.grade is None:
            self.grade = grades.default_sale_grade(self.product)
        return self


class OutputInput(BaseModel):
    product: Item
    qty: QtyOrZero  # in the product's unit: litres for oil, kg for the rest


class MaterialInput(BaseModel):
    material: Item
    # What stock of this material goes down by. The lines of a run add up to products +
    # wastage - returned.
    kg: Kg


class ProductionInput(EntryInput):
    """What went in and what came out. The server works out the weight balance and wastage
    (litres need the kg per litre, so that check is in entry_service), and which materials
    and outputs are allowed comes from the company's configuration."""

    # The raw materials used and how the stock out is split over them. One material may be
    # sent alone in `material` instead: it then takes the whole stock out.
    materials: list[MaterialInput] = Field(default=[], max_length=20)
    material: Item | None = None
    # Wastage on the run, if any, and what form it took. Stock goes down by outputs + wastage;
    # the wastage is never counted in the outputs.
    wastage_kg: Kg | None = None
    wastage_type: WastageType | None = None
    # Raw material put back into stock after the run; stock goes down by outputs + wastage - this.
    returned_kg: KgOrZero = Decimal(0)
    shift: int | None = Field(default=None, ge=1, le=3)
    # Operators on the shift (operator ids), picked by the production in-charge: at least one.
    crew_ids: list[int] = Field(min_length=1, max_length=50)
    # The machine the run was on, from the Manager's list.
    machine_id: int = Field(gt=0)
    running_hours: Decimal | None = Field(default=None, gt=0, le=24, max_digits=5, decimal_places=2)
    outputs: list[OutputInput] = Field(min_length=1, max_length=50)

    @field_validator("crew_ids")
    @classmethod
    def _unique_crew(cls, value: list[int]) -> list[int]:
        if any(v <= 0 for v in value):
            raise ValueError("unknown operator")
        return sorted(set(value))

    @model_validator(mode="after")
    def _outputs_fit_input(self) -> "ProductionInput":
        products = [o.product for o in self.outputs]
        if len(products) != len(set(products)):
            raise ValueError("each output can appear only once")
        if not any(o.qty > 0 for o in self.outputs):
            raise ValueError("enter at least one output")
        if (self.wastage_kg is None) != (self.wastage_type is None):
            raise ValueError("give both the wastage kg and its type, or neither")
        if not self.materials and not self.material:
            raise ValueError("choose the raw material used")
        used = [m.material for m in self.materials]
        if len(used) != len(set(used)):
            raise ValueError("each raw material can appear only once")
        return self


class EditReason(BaseModel):
    comment: Text = ""


class PurchaseUpdate(PurchaseInput, EditReason):
    # Required on edits, so leaving it out never quietly moves an entry to another grade.
    grade: Grade
    # Debit notes are reduced on a bill from its drawer, not by editing it.
    debit_note_ids: list[int] = Field(default=[], max_length=0)


class SaleUpdate(SaleInput, EditReason):
    grade: Grade  # type: ignore[assignment]


class ProductionUpdate(ProductionInput, EditReason):
    pass


class ActionRequest(BaseModel):
    comment: Text = ""

    @field_validator("comment")
    @classmethod
    def _strip(cls, value: str) -> str:
        return value.strip()


class DebitNoteInput(BaseModel):
    """A flag about the supplier for the team: any issue with this purchase. It changes
    nothing by itself; quantity and amount are only for the record."""

    # Left blank, the next number is given (DN-MR-00001).
    note_no: str = Field(default="", max_length=50)
    qty: Qty | None = None  # in the purchased item's unit
    amount: (
        Annotated[Decimal, Field(ge=0, le=100_000_000, max_digits=16, decimal_places=2)] | None
    ) = None
    reason: str = Field(min_length=1, max_length=2000)

    @field_validator("note_no", "reason")
    @classmethod
    def _strip(cls, value: str) -> str:
        return value.strip()

    @field_validator("reason")
    @classmethod
    def _reason(cls, value: str) -> str:
        if not value:
            raise ValueError("write what happened")
        return value


class CommentRequest(BaseModel):
    comment: str = Field(min_length=1, max_length=2000)

    @field_validator("comment")
    @classmethod
    def _not_blank(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("write a comment")
        return value.strip()


# ---------------------------------------------------------------------------
# Output
# ---------------------------------------------------------------------------


class EntryRow(BaseModel):
    """One line in any entry list. The same shape for purchases, sales and production."""

    type: EntryType
    id: int
    company_id: int
    company_code: str
    company_name: str
    ref_no: str
    entry_date: date
    status: EntryStatus
    grade: Grade  # always A for production
    escalated: bool  # an open escalation (see escalated_to)
    escalated_to: str | None  # "incharge" (Manager asked) or "manager" (Finance asked)
    party_name: str | None
    item: str  # material for purchases and production, product for sales
    qty: float  # in `unit`; the input weight for production
    unit: str  # "kg" or "L"
    rate: float | None
    amount: float | None
    invoice_no: str | None
    output_kg: float | None
    wastage_pct: float | None
    source: EntrySource
    created_by_name: str | None
    created_at: datetime
    # Purchases: the supplier's debit notes still waiting to come off a bill.
    open_debit_notes: int = 0
    # Purchases: how many entries (one per grade) its bill was saved as.
    bill_lines: int = 1


class StatusCount(BaseModel):
    status: EntryStatus
    count: int
    amount: float  # 0 for production


class EventRead(BaseModel):
    id: int
    action: str
    comment: str
    changes: dict | None
    actor_name: str | None
    created_at: datetime


class OutputRead(BaseModel):
    product: str
    qty: float
    unit: str
    qty_kg: float  # its weight


class MaterialRead(BaseModel):
    material: str
    kg: float  # what stock of it went down by


class CrewMember(BaseModel):
    id: int
    name: str


class MachineBrief(BaseModel):
    id: int
    code: str
    name: str


class DebitNoteRead(BaseModel):
    id: int
    note_no: str
    supplier_id: int | None
    supplier_name: str | None
    # The purchase it was raised on.
    purchase_id: int
    purchase_ref_no: str
    purchase_date: date
    invoice_no: str
    item: str | None
    qty: float | None
    unit: str
    amount: float | None
    reason: str
    created_by_name: str | None
    created_at: datetime
    # The later bill it was settled on; all None while the note is open.
    adjusted_purchase_id: int | None
    adjusted_ref_no: str | None
    adjusted_by_name: str | None
    adjusted_at: datetime | None
    is_open: bool


class EntryDetail(BaseModel):
    """Everything about one entry, its history, and which buttons the caller may press."""

    type: EntryType
    id: int
    company_id: int
    ref_no: str
    entry_date: date
    status: EntryStatus
    grade: Grade
    escalated_at: datetime | None = None
    escalated_to: str | None = None
    notes: str
    created_by_name: str | None
    approved_by_name: str | None
    approved_at: datetime | None
    verified_by_name: str | None
    verified_at: datetime | None
    created_at: datetime
    updated_at: datetime
    actions: list[str]
    events: list[EventRead]
    # Purchase / sale
    party_id: int | None = None
    party_name: str | None = None
    item: str
    qty: float  # in `unit`; the input weight for production
    unit: str
    rate: float | None = None  # per unit
    amount: float | None = None
    invoice_no: str | None = None
    vehicle_nos: list[str] = []  # purchases only
    # Purchases: an import's currency, price and exchange rate (see models/entries.py).
    origin: PurchaseOrigin = PurchaseOrigin.DOMESTIC
    currency: str = "INR"
    fx_rate: float | None = None
    foreign_rate: float | None = None
    foreign_amount: float | None = None
    customs_duty: float | None = None
    be_no: str | None = None
    be_date: date | None = None
    mawb_no: str | None = None
    source: EntrySource = EntrySource.MANUAL
    document_id: int | None = None
    # Purchase: debit notes raised on this bill, those this bill took off, and the
    # supplier's other notes still open (shown to everyone who enters or approves).
    debit_notes: list[DebitNoteRead] = []
    adjusted_debit_notes: list[DebitNoteRead] = []
    supplier_open_debit_notes: list[DebitNoteRead] = []
    # Production
    shift: int | None = None
    returned_kg: float | None = None
    processed_kg: float | None = None
    # Products + wastage: what stock went down by. NULL on runs saved before this rule.
    calculated_input_kg: float | None = None
    output_kg: float | None = None
    wastage_kg: float | None = None
    wastage_type: WastageType | None = None
    wastage_pct: float | None = None
    crew: list[CrewMember] = []
    machine: MachineBrief | None = None
    running_hours: float | None = None
    efficiency_pct: float | None = None  # running hours / shift hours
    kg_per_hour: float | None = None  # processed weight per running hour
    outputs: list[OutputRead] = []
    materials: list[MaterialRead] = []
