import dayjs from 'dayjs'
import type { CellObject, SheetData } from 'write-excel-file/browser'

/** How a value is shown in Excel. Numbers and dates stay real numbers and dates, so they can be added and sorted. */
export type ExcelKind = 'text' | 'count' | 'qty' | 'money' | 'percent' | 'date' | 'datetime'
export type ExcelValue = string | number | null | undefined

interface ExcelCell {
  value: ExcelValue
  kind: ExcelKind
}

export interface ExcelColumn<T> {
  title: string
  value: (row: T) => ExcelValue
  /** `percent` takes the app's 0 to 100 figures; `date` and `datetime` take ISO text. */
  kind?: ExcelKind
}

export interface ExcelSheet {
  name: string
  titles: string[]
  rows: ExcelCell[][]
}

/** Label and value pairs written on the "About" sheet: the filters in use. Empty values are left out. */
export type ExcelInfo = [label: string, value: string | false | null | undefined][]

/** One sheet: a row per record. */
export const sheet = <T>(name: string, rows: readonly T[], columns: ExcelColumn<T>[]): ExcelSheet => ({
  name,
  titles: columns.map((c) => c.title),
  rows: rows.map((r) => columns.map((c) => ({ value: c.value(r), kind: c.kind ?? 'text' }))),
})

/** A sheet of headline figures, one per row. */
export const figures = (name: string, rows: [label: string, value: ExcelValue, kind: ExcelKind][]): ExcelSheet => ({
  name,
  titles: ['Figure', 'Value'],
  rows: rows.map(([label, value, kind]) => [
    { value: label, kind: 'text' },
    { value, kind },
  ]),
})

// Indian grouping: 12,45,000
const indian = (decimals: string) => `[>=10000000]##\\,##\\,##\\,##0${decimals};[>=100000]##\\,##\\,##0${decimals};##,##0${decimals}`
const MONEY = indian('.00')
const WHOLE = indian('')
const FRACTION = indian('.0##')
const formatOf = (kind: ExcelKind, n: number) => (kind === 'money' ? MONEY : kind === 'percent' ? '0.00%' : kind === 'count' ? '0' : Number.isInteger(n) ? WHOLE : FRACTION)
const DATE_FORMATS = { date: 'dd mmm yyyy', datetime: 'dd mmm yyyy hh:mm AM/PM' }
const FIXED_WIDTH: Partial<Record<ExcelKind, number>> = { date: 13, datetime: 21 }
const MAX_TEXT = 32_000 // Excel refuses more than 32,767 characters in a cell

/** Control characters are not allowed inside an Excel file. */
const clean = (text: string) =>
  [...text]
    .filter((c) => c >= ' ' || c === '\n' || c === '\t')
    .join('')
    .slice(0, MAX_TEXT)

function toCell({ value, kind }: ExcelCell): CellObject | null {
  if (value === null || value === undefined || value === '') return null
  if (kind === 'date' || kind === 'datetime') {
    const d = dayjs(value)
    if (!d.isValid()) return null
    // Excel has no time zones: the clock time on screen is written as it is.
    const time = kind === 'date' ? Date.UTC(d.year(), d.month(), d.date()) : Date.UTC(d.year(), d.month(), d.date(), d.hour(), d.minute(), d.second())
    return { value: new Date(time), type: Date, format: DATE_FORMATS[kind] }
  }
  if (kind === 'text') return { value: clean(String(value)), type: String, format: '@' }
  const n = Number(value)
  if (!Number.isFinite(n)) return null
  return { value: kind === 'percent' ? n / 100 : n, type: Number, format: formatOf(kind, n), align: 'right' }
}

/** Excel sheet names: at most 31 characters, none of \ / ? * [ ] :, never the same twice. */
function sheetNames(names: string[]) {
  const used = new Set<string>()
  return names.map((raw) => {
    const base = raw.replace(/[\\/?*[\]:]/g, ' ').slice(0, 31).trim() || 'Sheet'
    let name = base
    for (let i = 2; used.has(name.toLowerCase()); i++) name = `${base.slice(0, 27)} ${i}`
    used.add(name.toLowerCase())
    return name
  })
}

function widthOf(s: ExcelSheet, i: number) {
  let max = s.titles[i].length
  for (const r of s.rows) max = Math.max(max, FIXED_WIDTH[r[i].kind] ?? String(r[i].value ?? '').length)
  return Math.min(Math.max(max + 2, 10), 60)
}

const header = (title: string): CellObject => ({ value: title, type: String, fontWeight: 'bold', backgroundColor: '#eef0f3', wrap: true, alignVertical: 'center' })

/** The workbook, ready for write-excel-file. */
export function workbook(sheets: ExcelSheet[], info: ExcelInfo) {
  const about = sheet(
    'About',
    info.filter(([, v]) => !!v),
    [
      { title: 'About this file', value: ([label]) => label },
      { title: '', value: ([, v]) => v || null },
    ],
  )
  const all = [...sheets, about]
  const names = sheetNames(all.map((s) => s.name))
  return all.map((s, n) => ({
    sheet: names[n],
    data: [s.titles.map(header), ...s.rows.map((r) => r.map(toCell))] as SheetData,
    columns: s.titles.map((_, i) => ({ width: widthOf(s, i) })),
    stickyRowsCount: 1,
    orientation: 'landscape' as const,
  }))
}

/** Saves the sheets as one .xlsx file. The Excel library is loaded only on the first export. */
export async function saveExcel(name: string, sheets: ExcelSheet[], info: ExcelInfo) {
  const { default: writeExcelFile } = await import('write-excel-file/browser')
  const file = `${name} ${dayjs().format('YYYY-MM-DD HHmm')}.xlsx`.replace(/[\\/:*?"<>|]/g, '-')
  await writeExcelFile(workbook(sheets, info)).toFile(file)
}
