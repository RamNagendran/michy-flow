// Mirrors server/app/schemas/document.py

import type { Grade, ImportFields } from './entries'

export interface ParsedValue<T = string | number> {
  value: T
  /** 0–100: how sure the reader is. */
  confidence: number
  /** qr = from the signed e-invoice QR · label = next to a printed label · pattern / arithmetic = worked out. */
  source: 'qr' | 'label' | 'pattern' | 'arithmetic'
}

export interface ParsedBill {
  party_name: ParsedValue<string> | null
  /** GST numbers of whoever sold and whoever bought, and every one found on the bill. */
  seller_gstin: ParsedValue<string> | null
  buyer_gstin: ParsedValue<string> | null
  gstins: string[]
  invoice_no: ParsedValue<string> | null
  invoice_date: ParsedValue<string> | null
  item: ParsedValue<string> | null
  item_text: string | null
  /** Suggested grade for a sales bill: B when it is for tyres, A for products. */
  grade: Grade | null
  hsn: string | null
  qty_on_bill: ParsedValue<number> | null
  /** As printed on the bill. */
  unit_on_bill: 'KG' | 'MT' | 'L' | 'KL' | null
  /** What qty and rate are in. */
  unit: 'kg' | 'L' | null
  qty: ParsedValue<number> | null
  rate_on_bill: ParsedValue<number> | null
  /** Per kg or per litre. */
  rate: ParsedValue<number> | null
  taxable_amount: ParsedValue<number> | null
  tax_amount: ParsedValue<number> | null
  total: ParsedValue<number> | null
  einvoice: boolean
  /** A customs Bill of Entry reads as an import: prices in `currency`, rate above in ₹. */
  origin: 'domestic' | 'import'
  currency: string | null
  fx_rate: ParsedValue<number> | null
  /** Per kg or per litre, in the currency. */
  foreign_rate: ParsedValue<number> | null
  foreign_amount: ParsedValue<number> | null
  customs_duty: ParsedValue<number> | null
  be_no: ParsedValue<string> | null
  be_date: ParsedValue<string> | null
  /** TOT.ASS VAL in ₹: the purchase amount of an import. */
  assessable_value: ParsedValue<number> | null
  mawb_no: ParsedValue<string> | null
  /** Container numbers on a Bill of Entry. */
  containers: string[]
  /** Vehicle numbers on a GST bill or e-way bill. */
  vehicle_nos: string[]
  warnings: string[]
}

export interface BillDocument {
  id: number
  company_id: number
  kind: 'purchase' | 'sale'
  filename: string
  content_type: 'application/pdf' | 'image/png' | 'image/jpeg'
  size_bytes: number
  pages: number
  method: 'pdf_text' | 'ocr' | 'none'
  created_at: string
  parsed: ParsedBill
  lines: string[]
  /** The supplier / buyer in this company whose GST number (or else name) matches the bill. */
  party_id: number | null
  /** Our GST number as the bill shows it (we are the buyer on a purchase, the seller on a sale). */
  company_gstin_on_bill: string | null
  /** The supplier's / buyer's GST number as the bill shows it. */
  party_gstin_on_bill: string | null
  /** Set when this exact file is already the bill of a live entry. */
  duplicate_of: string | null
}

/** What a person confirms on the review screen or types in by hand, before it is saved. */
export interface EntryDraft {
  companyId: number
  partyId: number
  invoiceNo: string
  date: string
  grade: Grade
  item: string
  /** In the item's unit: kg, or litres for oil. */
  qty: number
  rate: number
  documentId?: number
  /** GST numbers on the bill as confirmed (or corrected) by the person. */
  billCompanyGstin?: string | null
  billPartyGstin?: string | null
  /** Purchases: the supplier's open debit notes settled on this bill. */
  debitNoteIds?: number[]
  /** Purchases: vehicles the goods came in. */
  vehicleNos?: string[]
  /** Purchases: an import's currency figures and Bill of Entry. Left out for a domestic bill. */
  imported?: Omit<ImportFields, 'origin'>
  /** Imports: the bill's other grades, each saved as its own purchase under the same bill. */
  extraLines?: EntryDraftLine[]
}

/** One more grade on the same bill. */
export type EntryDraftLine = Pick<EntryDraft, 'grade' | 'item' | 'qty' | 'rate' | 'vehicleNos' | 'imported'>
