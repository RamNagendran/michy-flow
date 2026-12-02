import { itemName } from '../../data/catalog'
import { avgRate, type TradeView } from '../../hooks/queries/reports'
import { figures, sheet, type ExcelColumn, type ExcelSheet } from '../../utils/excel'
import { unitWord } from '../../utils/format'

type Sums = { bills: number; qty_kg: number; qty_l: number; amount: number }
const sums: ExcelColumn<Sums>[] = [
  { title: 'Bills', value: (r) => r.bills, kind: 'count' },
  { title: 'Quantity (kg)', value: (r) => r.qty_kg, kind: 'qty' },
  { title: 'Quantity (litres)', value: (r) => r.qty_l, kind: 'qty' },
  { title: 'Amount (₹)', value: (r) => r.amount, kind: 'money' },
]

/** The buying or selling analysis, exactly as filtered on screen. */
export function tradeSheets(v: TradeView, party: string, parties: string): ExcelSheet[] {
  const names = new Map(v.parties.map((p) => [p.key, p.name]))
  const total = v.totals.amount
  return [
    figures('Summary', [
      ['Amount (₹)', total, 'money'],
      ['Amount, last period (₹)', v.previous.amount, 'money'],
      ['Bills', v.totals.bills, 'count'],
      ['Quantity (kg)', v.totals.qty_kg, 'qty'],
      ['Quantity (litres)', v.totals.qty_l, 'qty'],
      [parties, v.totals.parties, 'count'],
    ]),
    sheet('Over time', v.series, [{ title: 'Period from', value: (p) => p.period, kind: 'date' }, ...sums]),
    sheet('By item', v.items, [
      { title: 'Item', value: (i) => itemName(i.item) },
      { title: 'Bills', value: (i) => i.bills, kind: 'count' },
      { title: 'Quantity', value: (i) => i.qty, kind: 'qty' },
      { title: 'Unit', value: (i) => unitWord(i.unit) },
      { title: 'Amount (₹)', value: (i) => i.amount, kind: 'money' },
      { title: 'Share %', value: (i) => (total ? (i.amount / total) * 100 : 0), kind: 'percent' },
      { title: 'Average rate (₹)', value: (i) => avgRate(i.amount, i.qty), kind: 'money' },
      { title: 'Lowest rate (₹)', value: (i) => i.min_rate, kind: 'money' },
      { title: 'Highest rate (₹)', value: (i) => i.max_rate, kind: 'money' },
    ]),
    sheet('Items over time', v.itemSeries, [
      { title: 'Period from', value: (i) => i.period, kind: 'date' },
      { title: 'Item', value: (i) => itemName(i.item) },
      { title: 'Bills', value: (i) => i.bills, kind: 'count' },
      { title: 'Quantity', value: (i) => i.qty, kind: 'qty' },
      { title: 'Unit', value: (i) => unitWord(i.unit) },
      { title: 'Amount (₹)', value: (i) => i.amount, kind: 'money' },
      { title: 'Average rate (₹)', value: (i) => avgRate(i.amount, i.qty), kind: 'money' },
    ]),
    sheet(parties, v.parties, [
      { title: party, value: (p) => p.name },
      { title: 'GST number', value: (p) => p.gstin },
      { title: 'City', value: (p) => p.city },
      ...sums,
      { title: 'Share %', value: (p) => (total ? (p.amount / total) * 100 : 0), kind: 'percent' },
      ...(v.unit
        ? ([
            { title: 'Average rate (₹)', value: (p) => avgRate(p.amount, v.unit === 'L' ? p.qty_l : p.qty_kg), kind: 'money' },
            { title: 'Lowest rate (₹)', value: (p) => p.min_rate, kind: 'money' },
            { title: 'Highest rate (₹)', value: (p) => p.max_rate, kind: 'money' },
            { title: 'Last rate (₹)', value: (p) => p.last_rate, kind: 'money' },
          ] as ExcelColumn<TradeView['parties'][number]>[])
        : []),
      { title: 'First bill', value: (p) => p.first_date, kind: 'date' },
      { title: 'Last bill', value: (p) => p.last_date, kind: 'date' },
    ]),
    sheet(`${parties} over time`, v.partySeries, [{ title: 'Period from', value: (p) => p.period, kind: 'date' }, { title: party, value: (p) => names.get(p.key) }, ...sums]),
    sheet('All grades', v.grades, [{ title: 'Grade', value: (g) => g.grade }, ...sums]),
    // Single bills come only with one item picked.
    ...(v.item && v.bills.length
      ? [
          sheet('Bills', v.bills, [
            { title: 'Date', value: (b) => b.entry_date, kind: 'date' },
            { title: 'Entry no.', value: (b) => b.ref_no },
            { title: party, value: (b) => names.get(b.key) },
            { title: `Quantity (${unitWord(v.unit ?? 'kg')})`, value: (b) => b.qty, kind: 'qty' },
            { title: 'Rate (₹)', value: (b) => b.rate, kind: 'money' },
            { title: 'Amount (₹)', value: (b) => b.amount, kind: 'money' },
          ]),
        ]
      : []),
  ]
}
