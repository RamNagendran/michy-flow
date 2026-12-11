import type { Dayjs } from 'dayjs'
import type { Grade, ImportFields } from '../types/entries'

export const CURRENCIES = ['USD', 'EUR', 'GBP', 'AED', 'CNY', 'JPY', 'SGD', 'AUD', 'CAD', 'CHF', 'MYR', 'THB', 'SAR', 'KRW', 'LKR']

/** The form values these fields fill, inside a parent antd Form. */
export interface ImportValues {
  currency?: string
  /** INV. AMT, in the currency. */
  foreignAmount?: number
  /** TOT.ASS VAL, in ₹. */
  assessableValue?: number
  fxRate?: number | null
  customsDuty?: number | null
  beNo?: string
  beDate?: Dayjs | null
  mawbNo?: string
}

/** ₹ per unit: the assessable value over the weight, as the server works it out. */
export const rupeeRate = (assessableValue: number | undefined, qty: number | undefined) => (assessableValue && qty ? Math.round((assessableValue / qty) * 10000) / 10000 : 0)

export const toImportFields = (v: ImportValues): Omit<ImportFields, 'origin'> => ({
  currency: v.currency!,
  foreign_amount: v.foreignAmount!,
  assessable_value: v.assessableValue!,
  fx_rate: v.fxRate ?? null,
  customs_duty: v.customsDuty ?? null,
  be_no: v.beNo!.trim(),
  be_date: v.beDate ? v.beDate.format('YYYY-MM-DD') : null,
  mawb_no: v.mawbNo!.trim(),
})

/** One grade on an import bill: its own containers and quantity. Bills never show grades; the company splits them. */
export interface ImportLine {
  grade: Grade
  item?: string
  qty?: number
  vehicleNos?: string[]
}

/** A grade with its part of the bill's money: the same rate per kg for every grade. */
export interface SplitLine extends Required<Pick<ImportValues, 'foreignAmount' | 'assessableValue'>> {
  grade: Grade
  item?: string
  qty: number
  vehicleNos: string[]
  customsDuty: number | null
}

const round2 = (x: number) => Math.round(x * 100) / 100

/** The bill's total quantity: all its grades added up. */
export const totalQty = (lines: ImportLine[]) => Math.round(lines.reduce((s, l) => s + (l?.qty ?? 0), 0) * 1000) / 1000

/**
 * Share the bill's money between its grades by quantity, so every grade has the same rate per kg. The first grade takes
 * what rounding leaves, so the grades always add up to the bill exactly.
 */
export function splitBill(bill: ImportValues, lines: ImportLine[]): SplitLine[] {
  const total = totalQty(lines)
  const share = (amount: number | null | undefined, qty: number, first: boolean) => {
    if (!amount) return 0
    if (!first) return total ? round2((amount * qty) / total) : 0
    return round2(amount - lines.slice(1).reduce((s, l) => s + (total ? round2((amount * (l?.qty ?? 0)) / total) : 0), 0))
  }
  return lines.map((l, i) => ({
    grade: l?.grade ?? 'A',
    item: l?.item,
    qty: l?.qty ?? 0,
    vehicleNos: l?.vehicleNos ?? [],
    foreignAmount: share(bill.foreignAmount, l?.qty ?? 0, i === 0),
    assessableValue: share(bill.assessableValue, l?.qty ?? 0, i === 0),
    customsDuty: bill.customsDuty ? share(bill.customsDuty, l?.qty ?? 0, i === 0) : null,
  }))
}

/** The grades that carry goods. A grade tab left empty (no quantity) is not saved. */
export const usedLines = (lines: ImportLine[]) => lines.filter((l) => (l?.qty ?? 0) > 0)

/** Both grade tabs, as a new import starts: everything in Grade A, Grade C empty. */
export const startLines = (a: Omit<ImportLine, 'grade'> = {}): ImportLine[] => [
  { grade: 'A', ...a },
  { grade: 'C' },
]
