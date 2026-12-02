import { itemName } from '../data/catalog'
import type { CompanySummary, GradeTotal, MoneyTotals, StockLine } from '../types/entries'
import type { OilKpi, PlantRow, ShiftRow, TrendPoint } from '../types/reports'
import { figures, sheet } from './excel'
import { unitWord } from './format'

// Sheets used by more than one page.

export const stockSheet = (name: string, lines: StockLine[]) =>
  sheet(name, lines, [
    { title: 'Item', value: (l) => itemName(l.item) },
    { title: 'Grade', value: (l) => l.grade },
    { title: 'Unit', value: (l) => unitWord(l.unit) },
    { title: 'In', value: (l) => l.provisional.in_qty, kind: 'qty' },
    { title: 'Out', value: (l) => l.provisional.out_qty, kind: 'qty' },
    { title: 'In stock', value: (l) => l.provisional.balance, kind: 'qty' },
    { title: 'In stock (final only)', value: (l) => l.confirmed.balance, kind: 'qty' },
  ])

export const itemTotalsSheet = (name: string, t: Pick<MoneyTotals, 'by_item'>) =>
  sheet(name, t.by_item, [
    { title: 'Item', value: (i) => itemName(i.item) },
    { title: 'Quantity', value: (i) => i.qty, kind: 'qty' },
    { title: 'Unit', value: (i) => unitWord(i.unit) },
    { title: 'Value (₹)', value: (i) => i.amount, kind: 'money' },
  ])

export const producedSheet = (s: CompanySummary) =>
  sheet('Produced', s.production.by_item, [
    { title: 'Product', value: (i) => itemName(i.item) },
    { title: 'Quantity', value: (i) => i.qty, kind: 'qty' },
    { title: 'Unit', value: (i) => unitWord(i.unit) },
  ])

/** Purchases and sales side by side, per grade. */
export function gradeSheet(s: CompanySummary) {
  const rows = s.purchases.by_grade.map((bought, i) => ({ bought, sold: s.sales.by_grade[i] as GradeTotal }))
  return sheet('By grade', rows, [
    { title: 'Grade', value: (r) => r.bought.grade },
    { title: 'Purchase bills', value: (r) => r.bought.count, kind: 'count' },
    { title: 'Bought (kg)', value: (r) => r.bought.qty_kg, kind: 'qty' },
    { title: 'Bought (litres)', value: (r) => r.bought.qty_l, kind: 'qty' },
    { title: 'Spent (₹)', value: (r) => r.bought.amount, kind: 'money' },
    { title: 'Sale invoices', value: (r) => r.sold.count, kind: 'count' },
    { title: 'Sold (kg)', value: (r) => r.sold.qty_kg, kind: 'qty' },
    { title: 'Sold (litres)', value: (r) => r.sold.qty_l, kind: 'qty' },
    { title: 'Received (₹)', value: (r) => r.sold.amount, kind: 'money' },
    { title: 'Difference (₹)', value: (r) => r.sold.amount - r.bought.amount, kind: 'money' },
  ])
}

/** The period's headline figures. */
export const summarySheet = (s: CompanySummary) =>
  figures('Summary', [
    ['Purchases (₹)', s.purchases.amount, 'money'],
    ['Purchase bills', s.purchases.count, 'count'],
    ['Bought (kg)', s.purchases.qty_kg, 'qty'],
    ['Sales (₹)', s.sales.amount, 'money'],
    ['Sale invoices', s.sales.count, 'count'],
    ['Sold (kg)', s.sales.qty_kg, 'qty'],
    ['Sold (litres)', s.sales.qty_l, 'qty'],
    ['Sales minus purchases (₹)', s.sales.amount - s.purchases.amount, 'money'],
    ['Final purchases only (₹)', s.purchases.verified_amount, 'money'],
    ['Final sales only (₹)', s.sales.verified_amount, 'money'],
    ['Production runs', s.production.count, 'count'],
    ['Raw material used (kg)', s.production.processed_kg, 'qty'],
    ['Produced (kg)', s.production.output_kg, 'qty'],
    ['Wastage (kg)', s.production.wastage_kg, 'qty'],
    ['Entries not final yet', s.queue.pending + s.queue.approved + s.queue.change_requested, 'count'],
  ])

export const trendSheet = (series: TrendPoint[]) =>
  sheet('Over time', series, [
    { title: 'Period from', value: (p) => p.period, kind: 'date' },
    { title: 'Purchases (₹)', value: (p) => p.purchase_amount, kind: 'money' },
    { title: 'Bought (kg)', value: (p) => p.purchase_kg, kind: 'qty' },
    { title: 'Sales (₹)', value: (p) => p.sales_amount, kind: 'money' },
    { title: 'Sold (kg)', value: (p) => p.sales_kg, kind: 'qty' },
    { title: 'Sold (litres)', value: (p) => p.sales_l, kind: 'qty' },
    { title: 'Processed (kg)', value: (p) => p.processed_kg, kind: 'qty' },
    { title: 'Output (kg)', value: (p) => p.output_kg, kind: 'qty' },
    { title: 'Wastage (kg)', value: (p) => p.wastage_kg, kind: 'qty' },
    { title: 'Wastage %', value: (p) => p.wastage_pct, kind: 'percent' },
  ])

/** The oil KPI over time; nothing for people or companies without it. */
export const oilSheets = (kpi: OilKpi | null) =>
  kpi
    ? [
        sheet('Oil KPI', kpi.series, [
          { title: 'Period from', value: (p) => p.period, kind: 'date' },
          // Nothing processed: no oil %, not 0%.
          { title: 'Oil %', value: (p) => (p.processed_kg > 0 ? p.pct : null), kind: 'percent' },
          { title: 'Oil (litres)', value: (p) => p.oil_l, kind: 'qty' },
          { title: 'Oil (kg)', value: (p) => p.oil_kg, kind: 'qty' },
          { title: 'Processed (kg)', value: (p) => p.processed_kg, kind: 'qty' },
          { title: 'Target %', value: () => kpi.green_at, kind: 'percent' },
        ]),
      ]
    : []

export const shiftSheet = (rows: ShiftRow[]) =>
  sheet('Shifts', rows, [
    { title: 'Shift', value: (r) => (r.shift ? `Shift ${r.shift}` : 'No shift') },
    { title: 'Runs', value: (r) => r.runs, kind: 'count' },
    { title: 'Hours', value: (r) => r.hours, kind: 'qty' },
    { title: 'Processed (kg)', value: (r) => r.processed_kg, kind: 'qty' },
    { title: 'Output (kg)', value: (r) => r.output_kg, kind: 'qty' },
    { title: 'Wastage (kg)', value: (r) => r.wastage_kg, kind: 'qty' },
    { title: 'kg per hour', value: (r) => r.kg_per_hour, kind: 'qty' },
    { title: 'Efficiency %', value: (r) => r.efficiency_pct, kind: 'percent' },
  ])

/** Operators, or machines (with their number). */
export const plantSheet = (name: string, rows: PlantRow[], machines = false) =>
  sheet(name, rows, [
    ...(machines ? [{ title: 'Machine number', value: (r: PlantRow) => r.code }] : []),
    { title: 'Name', value: (r) => r.name },
    { title: 'Active', value: (r) => (r.is_active ? 'Yes' : 'No') },
    { title: 'Runs', value: (r) => r.runs, kind: 'count' },
    { title: 'Hours', value: (r) => r.hours, kind: 'qty' },
    { title: 'Processed (kg)', value: (r) => r.processed_kg, kind: 'qty' },
    { title: 'Output (kg)', value: (r) => r.output_kg, kind: 'qty' },
    { title: 'Wastage (kg)', value: (r) => r.wastage_kg, kind: 'qty' },
    { title: 'Wastage %', value: (r) => r.wastage_pct, kind: 'percent' },
    { title: 'kg per hour', value: (r) => r.kg_per_hour, kind: 'qty' },
    { title: 'Efficiency %', value: (r) => r.efficiency_pct, kind: 'percent' },
  ])
