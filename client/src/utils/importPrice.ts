import type { Dayjs } from 'dayjs'
import type { ImportFields } from '../types/entries'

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
