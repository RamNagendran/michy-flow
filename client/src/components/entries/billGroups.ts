import type { EntryRow, EntryStatus, Grade } from '../../types/entries'

/** A purchase bill saved as one entry per grade (e.g. an import with Grade A and Grade C containers). */
export interface BillInfo {
  key: string
  /** The entries of this bill on the page. */
  rows: EntryRow[]
  grades: Grade[]
  items: string[]
  statuses: EntryStatus[]
  /** Grades the whole bill has, some maybe on another page or filtered out. */
  total: number
}

/** A list row: an entry, or a bill header with its grade entries as `children`. */
export type ListRow = EntryRow & { bill?: BillInfo; children?: ListRow[]; inBill?: boolean; lastInBill?: boolean }

const billKey = (r: EntryRow) => `bill-${r.company_id}-${r.party_name}-${(r.invoice_no ?? '').toUpperCase()}`
export const rowKey = (r: ListRow) => r.bill?.key ?? `${r.type}-${r.id}`

/** Put the grades of one bill under a bill row, where the first of them is on the page. Others stay as they are. */
export function groupBills(rows: EntryRow[] = []): ListRow[] {
  const byBill = new Map<string, EntryRow[]>()
  for (const r of rows) if (r.type === 'purchase' && r.bill_lines > 1) byBill.set(billKey(r), [...(byBill.get(billKey(r)) ?? []), r])
  const out: ListRow[] = []
  const done = new Set<string>()
  for (const r of rows) {
    const key = r.type === 'purchase' && r.bill_lines > 1 ? billKey(r) : null
    const mates = key ? byBill.get(key)! : []
    if (!key || mates.length < 2) {
      out.push(r)
      continue
    }
    if (done.has(key)) continue
    done.add(key)
    const units = new Set(mates.map((m) => m.unit))
    out.push({
      ...mates[0],
      qty: units.size === 1 ? mates.reduce((s, m) => s + m.qty, 0) : 0,
      amount: mates.reduce((s, m) => s + (m.amount ?? 0), 0),
      open_debit_notes: Math.max(...mates.map((m) => m.open_debit_notes)),
      bill: {
        key,
        rows: mates,
        grades: [...new Set(mates.map((m) => m.grade))],
        items: [...new Set(mates.map((m) => m.item))],
        statuses: [...new Set(mates.map((m) => m.status))],
        total: Math.max(...mates.map((m) => m.bill_lines)),
      },
      children: mates.map((m, i) => ({ ...m, inBill: true, lastInBill: i === mates.length - 1 })),
    })
  }
  return out
}
