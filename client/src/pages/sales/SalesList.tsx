import EntryListPage from '../../components/entries/EntryListPage'
import { itemName } from '../../data/catalog'
import { formatINRShort, formatKgAndL, formatQty } from '../../utils/format'

export default function SalesList() {
  return (
    <EntryListPage
      type="sale"
      title="Sales"
      subtitle="All sales. Oil is sold in litres. Stock changes when the Manager approves. Sales become final after Finance approves."
      newPath="/sales/new"
      newLabel="Record a sale"
      enter="enter_sales"
      kpis={(t) => {
        // Quantity first, money second. The three items sold most in the period.
        const top = [...t.sales.by_item].sort((a, b) => b.qty - a.qty).slice(0, 3)
        return [
          { label: 'Sold', value: formatKgAndL(t.sales.qty_kg, t.sales.qty_l), sub: `${formatINRShort(t.sales.amount)} · ${t.sales.count} invoices` },
          ...top.map((i) => ({ label: `${itemName(i.item)} sold`, value: formatQty(i.qty, i.unit), sub: formatINRShort(i.amount) })),
          ...Array.from({ length: 3 - top.length }, () => ({ label: 'No other sales', value: '—', sub: 'nothing sold' })),
        ]
      }}
    />
  )
}
