import dayjs from 'dayjs'
import { itemName } from '../../data/catalog'
import type { StockCheck, WastageMonth } from '../../types/reports'
import { sheet } from '../../utils/excel'
import { unitWord } from '../../utils/format'
import { statusMeta } from './wastageMeta'

export const monthSheet = (months: WastageMonth[]) =>
  sheet('Months', [...months].reverse(), [
    { title: 'Month', value: (m) => dayjs(m.month).format('MMM YYYY') },
    { title: 'Status', value: (m) => statusMeta[m.status].label },
    { title: 'Runs', value: (m) => m.runs, kind: 'count' },
    { title: 'Processed (kg)', value: (m) => m.processed_kg, kind: 'qty' },
    { title: 'Output (kg)', value: (m) => m.output_kg, kind: 'qty' },
    { title: 'Missing in stock count (kg)', value: (m) => m.counted_kg, kind: 'qty' },
    { title: 'Worked out wastage (kg)', value: (m) => m.calculated_kg, kind: 'qty' },
    { title: 'Wastage (kg)', value: (m) => m.wastage_kg, kind: 'qty' },
    { title: 'Wastage %', value: (m) => m.wastage_pct, kind: 'percent' },
    { title: 'Changed by Super Admin', value: (m) => (m.changed ? 'Yes' : 'No') },
    { title: 'Approved by', value: (m) => m.approved_by_name },
    { title: 'Approved on', value: (m) => m.approved_at, kind: 'datetime' },
  ])

/** One row per counted item. */
export const stockCheckSheet = (checks: StockCheck[]) =>
  sheet(
    'Stock checks',
    checks.flatMap((c) => c.lines.map((l) => ({ c, l }))),
    [
      { title: 'Counted on', value: (r) => r.c.counted_on, kind: 'date' },
      { title: 'Counted by', value: (r) => r.c.counted_by_name },
      { title: 'Item', value: (r) => itemName(r.l.item) },
      { title: 'Grade', value: (r) => r.l.grade },
      { title: 'Unit', value: (r) => unitWord(r.l.unit) },
      { title: 'In books', value: (r) => r.l.book_qty, kind: 'qty' },
      { title: 'Counted', value: (r) => r.l.counted_qty, kind: 'qty' },
      { title: 'Short (minus = extra)', value: (r) => r.l.difference, kind: 'qty' },
      { title: 'Note', value: (r) => r.c.note },
    ],
  )
