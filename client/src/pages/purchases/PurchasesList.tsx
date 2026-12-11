import EntryListPage from '../../components/entries/EntryListPage'
import type { GradeTotal } from '../../types/entries'
import { formatINRShort, formatKg, formatKgAndL } from '../../utils/format'

// Goods that really arrived: Grade C is a paper record only.
const physical = (grades: GradeTotal[]) => grades.filter((g) => g.grade !== 'C').reduce((s, g) => s + g.qty_kg, 0)

export default function PurchasesList() {
  return (
    <EntryListPage
      type="purchase"
      title="Purchases"
      subtitle="All purchase bills. Stock changes when the Manager approves. Bills become final after Finance approves."
      newPath="/purchases/new"
      newLabel="Record a purchase"
      enter="enter_purchase"
      kpis={(t) => [
        // Quantity first, money second.
        { label: 'Raw material received', value: formatKg(physical(t.purchases.by_grade)), sub: 'Grade A and B' },
        { label: 'Grade C (bill only)', value: formatKgAndL(t.purchases.by_grade[2].qty_kg, t.purchases.by_grade[2].qty_l), sub: `${t.purchases.by_grade[2].count} bills` },
        { label: 'Bills', value: String(t.purchases.count), sub: `${formatINRShort(t.purchases.amount)} spent · not counting rejected` },
        { label: 'Waiting for review', value: String(t.queue.pending + t.queue.approved + t.queue.change_requested), sub: 'all entry types, any date' },
      ]}
    />
  )
}
