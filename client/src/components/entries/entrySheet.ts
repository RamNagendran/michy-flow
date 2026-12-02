import { itemName } from '../../data/catalog'
import type { EntryRow, EntryType } from '../../types/entries'
import { statusMeta } from '../../utils/entryStatus'
import { sheet, type ExcelColumn } from '../../utils/excel'
import { unitWord } from '../../utils/format'

export const entryTypeName: Record<EntryType, string> = { purchase: 'Purchases', sale: 'Sales', production: 'Production' }
const typeWord: Record<EntryType, string> = { purchase: 'Purchase', sale: 'Sale', production: 'Production' }

/** "Purchases", or "Entries" for a mixed list. */
export const entryListName = (types: EntryType[]) => (types.length === 1 ? entryTypeName[types[0]] : 'Entries')

/** The entry list as a sheet; columns follow the kinds of entry in it. */
export function entrySheet(types: EntryType[], rows: EntryRow[]) {
  const only = types.length === 1 ? types[0] : null
  const trade = only !== 'production'
  const columns: (ExcelColumn<EntryRow> | false)[] = [
    { title: 'Entry no.', value: (r) => r.ref_no },
    { title: 'Date', value: (r) => r.entry_date, kind: 'date' },
    !only && { title: 'Type', value: (r) => typeWord[r.type] },
    { title: 'Company', value: (r) => r.company_name },
    trade && { title: only === 'sale' ? 'Buyer' : only === 'purchase' ? 'Supplier' : 'Supplier / buyer', value: (r) => r.party_name },
    trade && { title: 'Bill no.', value: (r) => r.invoice_no },
    { title: only === 'production' ? 'Raw material' : 'Item', value: (r) => itemName(r.item) },
    { title: 'Grade', value: (r) => r.grade },
    { title: only === 'production' ? 'Input' : 'Quantity', value: (r) => r.qty, kind: 'qty' },
    { title: 'Unit', value: (r) => unitWord(r.unit) },
    trade && { title: 'Rate (₹)', value: (r) => r.rate, kind: 'money' },
    trade && { title: 'Value (₹)', value: (r) => r.amount, kind: 'money' },
    only !== 'purchase' && only !== 'sale' && { title: 'Output (kg)', value: (r) => r.output_kg, kind: 'qty' },
    only !== 'purchase' && only !== 'sale' && { title: 'Wastage %', value: (r) => r.wastage_pct, kind: 'percent' },
    { title: 'Status', value: (r) => statusMeta[r.status].label },
    { title: 'Sent back to', value: (r) => (r.escalated_to === 'incharge' ? 'In-charge' : r.escalated_to === 'manager' ? 'Manager' : null) },
    (!only || only === 'purchase') && { title: 'Open debit notes', value: (r) => r.open_debit_notes || null, kind: 'count' },
    trade && { title: 'Entered from', value: (r) => (r.type === 'production' ? null : r.source === 'ai' ? 'Bill' : 'Typed in') },
    { title: 'Entered by', value: (r) => r.created_by_name },
    { title: 'Entered on', value: (r) => r.created_at, kind: 'datetime' },
  ]
  return sheet(
    entryListName(types),
    rows,
    columns.filter((c) => !!c),
  )
}
