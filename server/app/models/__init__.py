"""Import every model here so Base.metadata is complete for Alembic autogenerate."""

from app.models.account import Account
from app.models.audit_log import AuditLog
from app.models.base import Base
from app.models.catalog_tables import CatalogItem, CompanyType
from app.models.company import Company
from app.models.debit_note import DebitNote
from app.models.document import Document
from app.models.entries import (
    EntryCounter,
    EntryEvent,
    Production,
    ProductionMaterial,
    ProductionOutput,
    Purchase,
    Sale,
)
from app.models.membership import CompanyMembership
from app.models.operator import Machine, Operator
from app.models.otp_code import OtpCode
from app.models.party import Party
from app.models.user import User
from app.models.wastage import (
    StockCheck,
    StockCheckLine,
    WastageAdjustment,
    WastageMonthEvent,
    WastageMonthRecord,
)

__all__ = [
    "Account",
    "AuditLog",
    "Base",
    "CatalogItem",
    "Company",
    "CompanyType",
    "CompanyMembership",
    "DebitNote",
    "Document",
    "EntryCounter",
    "EntryEvent",
    "Machine",
    "Operator",
    "OtpCode",
    "Party",
    "Production",
    "ProductionMaterial",
    "ProductionOutput",
    "Purchase",
    "Sale",
    "StockCheck",
    "StockCheckLine",
    "User",
    "WastageAdjustment",
    "WastageMonthEvent",
    "WastageMonthRecord",
]
