import { useMemo, useState } from 'react'
import { DatePicker, Input, Pagination, Select, Table, Tag, Tooltip } from 'antd'
import { SearchOutlined, WarningFilled } from '@ant-design/icons'
import type { ColumnsType } from 'antd/es/table'
import type { Dayjs } from 'dayjs'
import { itemName, WASTAGE_ALERT_PCT } from '../../data/catalog'
import { useEntries } from '../../hooks/queries/entries'
import { useExport, type ExportSpec } from '../../hooks/useExport'
import { useIsMobile } from '../../hooks/useIsMobile'
import { FilterButton, FilterChips, FilterField, FilterSheet, type FilterChip } from '../FilterSheet'
import type { Company } from '../../types/auth'
import type { EntryRow, EntryStatus, EntryType, EscalatedTo, Grade } from '../../types/entries'
import { formatDate, formatINR, formatKg, formatPercent, formatQty, formatRateIn } from '../../utils/format'
import { GradeTag, SourceTag, StatusTag } from '../ui'
import { GRADES, gradeInfo } from '../../data/grades'
import { fetchAll } from '../../services/fetchAll'
import { API_ROUTES } from '../../utils/apiRoutes'
import { statusMeta } from '../../utils/entryStatus'
import ExportButton from '../ExportButton'
import { entryListName, entrySheet } from './entrySheet'
import EntryCards, { Item } from './EntryCards'
import { typeMeta } from './typeMeta'
import EntryDrawer, { type EntryRef } from './EntryDrawer'
import BillChip from './BillChip'
import { groupBills, rowKey, type ListRow } from './billGroups'

function columnsFor(types: EntryType[], showCompany: boolean): ColumnsType<ListRow> {
  const only = types.length === 1 ? types[0] : null
  const cols: ColumnsType<ListRow> = [
    {
      title: 'Entry',
      key: 'ref',
      render: (_, r) =>
        r.bill ? (
          <div>
            <span className="strong">Bill {r.invoice_no}</span>
            <div className="faint" style={{ fontSize: 12.5 }}>
              {formatDate(r.entry_date)} · {r.bill.rows.length < r.bill.total ? `${r.bill.rows.length} of ${r.bill.total}` : r.bill.rows.length} grades
            </div>
          </div>
        ) : (
          <div>
            <span className="id-link">{r.ref_no}</span>
            <div style={{ fontSize: 12.5, display: 'flex', gap: 6 }}>
              {!only && (
                <span style={{ color: typeMeta[r.type].fg, fontWeight: 700 }}>
                  {typeMeta[r.type].icon} {typeMeta[r.type].label} ·
                </span>
              )}
              <span className="faint">{r.inBill ? gradeInfo(r.grade).name : formatDate(r.entry_date)}</span>
            </div>
            {!r.inBill && r.bill_lines > 1 && <BillChip of={r.bill_lines} />}
          </div>
        ),
    },
  ]
  if (showCompany) cols.push({ title: 'Company', key: 'company', render: (_, r) => <b>{r.company_name}</b> })
  if (only !== 'production') {
    cols.push({
      title: only === 'sale' ? 'Buyer' : only === 'purchase' ? 'Supplier' : 'Supplier / buyer',
      key: 'party',
      render: (_, r) =>
        r.inBill ? (
          <span className="faint" style={{ fontSize: 12.5 }}>
            Same bill
          </span>
        ) : r.party_name ? (
          <div>
            <div style={{ fontWeight: 700 }}>{r.party_name}</div>
            {r.invoice_no && !r.bill && (
              <div className="faint" style={{ fontSize: 12.5 }}>
                Bill {r.invoice_no}
              </div>
            )}
            {r.open_debit_notes > 0 && (
              <Tooltip title="This supplier has open debit notes from earlier bills. Open the entry to read them.">
                <Tag color="orange" icon={<WarningFilled />} style={{ marginTop: 4 }}>
                  {r.open_debit_notes === 1 ? 'Debit note open' : `${r.open_debit_notes} debit notes open`}
                </Tag>
              </Tooltip>
            )}
          </div>
        ) : (
          <span className="faint">—</span>
        ),
    })
  }
  cols.push(
    {
      title: only === 'production' ? 'Raw material' : 'Item',
      key: 'item',
      render: (_, r) => (
        <span style={{ display: 'inline-flex', gap: 4, flexWrap: 'wrap' }}>
          {(r.bill?.items ?? [r.item]).map((i) => (
            <Item key={i} id={i} />
          ))}
        </span>
      ),
    },
    {
      title: 'Grade',
      key: 'grade',
      align: 'center',
      render: (_, r) => (
        <span style={{ display: 'inline-flex', gap: 4 }}>
          {(r.bill?.grades ?? [r.grade]).map((g) => (
            <GradeTag key={g} grade={g} />
          ))}
        </span>
      ),
    },
    {
      title: only === 'production' ? 'Input' : 'Quantity',
      key: 'qty',
      align: 'right',
      render: (_, r) => (r.bill && !r.qty ? <span className="faint">—</span> : <span className="num strong">{formatQty(r.qty, r.unit)}</span>),
    },
  )
  if (only === 'production' || !only) {
    cols.push({
      title: 'Output · wastage',
      key: 'out',
      align: 'right',
      render: (_, r) =>
        r.output_kg === null ? (
          <span className="faint">—</span>
        ) : (
          <div className="num">
            <div style={{ fontWeight: 700 }}>{formatKg(r.output_kg)}</div>
            <div style={{ fontSize: 12.5, color: (r.wastage_pct ?? 0) > WASTAGE_ALERT_PCT ? '#D4380D' : '#8a919e', fontWeight: 700 }}>
              {(r.wastage_pct ?? 0) > WASTAGE_ALERT_PCT && <WarningFilled />} {formatPercent(r.wastage_pct ?? 0)} wastage
            </div>
          </div>
        ),
    })
  }
  if (only !== 'production') {
    cols.push({
      title: 'Value',
      key: 'value',
      align: 'right',
      render: (_, r) =>
        r.amount === null ? (
          <span className="faint">—</span>
        ) : (
          <div className="num">
            <div style={{ fontWeight: 800 }}>{formatINR(r.amount)}</div>
            <div className="faint" style={{ fontSize: 12.5 }}>
              {r.bill ? 'Bill total' : formatRateIn(r.rate ?? 0, r.unit)}
            </div>
          </div>
        ),
    })
  }
  cols.push({
    title: 'Status',
    key: 'status',
    fixed: 'right',
    render: (_, r) =>
      r.bill ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4, alignItems: 'flex-start' }}>
          {r.bill.statuses.map((s) => (
            <StatusTag key={s} status={s} />
          ))}
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4, alignItems: 'flex-start' }}>
          <StatusTag status={r.status} />
          <span className="faint" style={{ fontSize: 12 }}>
            {r.type !== 'production' && <SourceTag source={r.source} />} {r.created_by_name && `by ${r.created_by_name}`}
          </span>
        </div>
      ),
  })
  return cols
}

interface Props {
  types: EntryType[]
  companies: Company[]
  /** Fixed status filter (e.g. a review queue). Hides the status picker. */
  statuses?: EntryStatus[]
  pageSize?: number
  compact?: boolean
  /** Only one supplier's or buyer's entries. */
  partyId?: number
  /** Only this item. */
  item?: string
  /** Only entries with (true) or without (false) an open escalation. */
  escalated?: boolean
  /** Only entries escalated to this side. */
  escalatedTo?: EscalatedTo
}

/** Entries from the server with search, filters and paging. Click a row for the full entry. On a phone, a card per entry. */
export default function EntryTable({ types, companies, statuses, pageSize = 15, compact, partyId, item, escalated, escalatedTo }: Props) {
  const [page, setPage] = useState(1)
  const [q, setQ] = useState('')
  const [status, setStatus] = useState<EntryStatus>()
  const [grade, setGrade] = useState<Grade>()
  const [range, setRange] = useState<[Dayjs | null, Dayjs | null] | null>(null)
  const [open, setOpen] = useState<EntryRef | null>(null)
  const [sheetOpen, setSheetOpen] = useState(false)
  // Bills with more than one grade show open; these are the ones folded.
  const [folded, setFolded] = useState<string[]>([])
  const mobile = useIsMobile()

  const query = useMemo(
    () => ({
      type: types,
      company_id: companies.map((c) => c.id),
      status: statuses ?? (status ? [status] : undefined),
      grade: grade ? [grade] : undefined,
      party_id: partyId,
      item,
      escalated,
      escalated_to: escalatedTo,
      q: q.trim() || undefined,
      date_from: range?.[0]?.format('YYYY-MM-DD'),
      date_to: range?.[1]?.format('YYYY-MM-DD'),
      page,
      page_size: pageSize,
    }),
    [types, companies, statuses, status, grade, q, range, page, pageSize, partyId, item, escalated, escalatedTo],
  )
  const entries = useEntries(query, companies.length > 0)
  const rows = useMemo(() => groupBills(entries.data?.items), [entries.data])
  const fold = (key: string) => setFolded((f) => (f.includes(key) ? f.filter((k) => k !== key) : [...f, key]))
  const reset =
    <T,>(set: (v: T) => void) =>
    (v: T) => {
      set(v)
      setPage(1)
    }
  const openRow = (r: EntryRow) => setOpen({ companyId: r.company_id, type: r.type, id: r.id })

  const showStatus = !statuses
  const showGrade = !types.every((t) => t === 'production')
  const statusOptions = (Object.keys(statusMeta) as EntryStatus[]).map((s) => ({ value: s, label: statusMeta[s].label }))
  const gradeOptions = GRADES.map((g) => ({ value: g.id, label: g.name }))
  const search = (
    <Input
      prefix={<SearchOutlined className="faint" />}
      placeholder="Search reference, bill no. or party"
      style={mobile ? { flex: 1, minWidth: 0 } : { width: 280 }}
      allowClear
      value={q}
      onChange={(e) => reset(setQ)(e.target.value)}
    />
  )
  const count = <Tag style={{ marginInlineEnd: 0 }}>{entries.data?.total ?? 0} entries</Tag>
  // Every entry the filters match, not only this page.
  const exportSpec: ExportSpec = {
    name: entryListName(types),
    build: async () => [entrySheet(types, await fetchAll<EntryRow>(API_ROUTES.entries.list, query, (r) => `${r.type}-${r.id}`))],
    filters: [
      ['Status', (statuses ?? (status ? [status] : [])).map((s) => statusMeta[s].label).join(', ')],
      ['Sent back to', escalatedTo && (escalatedTo === 'incharge' ? 'In-charge' : 'Manager')],
      ['Grade', grade && `Grade ${grade}`],
      ['Item', item && itemName(item)],
      ['Party', partyId ? entries.data?.items[0]?.party_name : null],
      ['Search', q.trim()],
      ['Dates', range?.[0] && range[1] && `${range[0].format('DD MMM YYYY')} – ${range[1].format('DD MMM YYYY')}`],
    ],
  }
  const canExport = useExport(exportSpec).allowed
  // On a phone: filters in use as chips; the pickers themselves are in the sheet.
  const chips: FilterChip[] = [
    showStatus && status && { key: 'status', label: statusMeta[status].label, clear: () => reset(setStatus)(undefined) },
    showGrade && grade && { key: 'grade', label: GRADES.find((g) => g.id === grade)?.name ?? grade, clear: () => reset(setGrade)(undefined) },
    range?.[0] && range[1] && { key: 'dates', label: `${range[0].format('D MMM')} – ${range[1].format('D MMM YYYY')}`, clear: () => reset(setRange)(null) },
  ].filter((c) => !!c)
  const clearFilters = () => {
    setStatus(undefined)
    setGrade(undefined)
    setRange(null)
    setPage(1)
  }

  return (
    <>
      {!compact && !mobile && (
        <div style={{ display: 'flex', gap: 10, padding: 16, flexWrap: 'wrap', alignItems: 'center' }}>
          {search}
          {showStatus && <Select allowClear placeholder="Any status" style={{ width: 190 }} value={status} onChange={reset(setStatus)} options={statusOptions} />}
          {showGrade && <Select allowClear placeholder="Any grade" style={{ width: 200 }} value={grade} onChange={reset(setGrade)} options={gradeOptions} />}
          <DatePicker.RangePicker format="DD MMM YYYY" value={range} onChange={reset(setRange)} />
          <div style={{ flex: 1 }} />
          {count}
          <ExportButton {...exportSpec} />
        </div>
      )}
      {compact && canExport && (
        <div style={{ display: 'flex', justifyContent: 'flex-end', padding: 12 }}>
          <ExportButton {...exportSpec} size="small" />
        </div>
      )}
      {!compact && mobile && (
        <div className="m-list-filters">
          <div className="m-filter-row">
            {search}
            <FilterButton label="Status & dates" count={chips.length} onClick={() => setSheetOpen(true)} />
          </div>
          <FilterChips
            chips={chips}
            extra={
              <>
                {count}
                <ExportButton {...exportSpec} size="small" />
              </>
            }
          />
          <FilterSheet title="Status & dates" open={sheetOpen} onClose={() => setSheetOpen(false)} onReset={clearFilters} canReset={chips.length > 0}>
            {showStatus && (
              <FilterField label="Status">
                <Select allowClear placeholder="Any status" style={{ width: '100%' }} value={status} onChange={reset(setStatus)} options={statusOptions} />
              </FilterField>
            )}
            {showGrade && (
              <FilterField label="Grade">
                <Select allowClear placeholder="Any grade" style={{ width: '100%' }} value={grade} onChange={reset(setGrade)} options={gradeOptions} />
              </FilterField>
            )}
            <FilterField label="Dates">
              <DatePicker.RangePicker format="DD MMM YYYY" value={range} onChange={reset(setRange)} style={{ width: '100%' }} />
            </FilterField>
          </FilterSheet>
        </div>
      )}
      {mobile ? (
        <>
          <EntryCards rows={rows} loading={entries.isFetching} showType={types.length > 1} showCompany={companies.length > 1} onOpen={openRow} />
          {(entries.data?.total ?? 0) > pageSize && (
            <Pagination simple align="center" current={page} pageSize={pageSize} total={entries.data?.total} onChange={setPage} style={{ padding: '4px 0 16px' }} />
          )}
        </>
      ) : (
        <Table<ListRow>
          scroll={{ x: 'max-content' }}
          rowKey={rowKey}
          loading={entries.isFetching}
          columns={columnsFor(types, companies.length > 1)}
          dataSource={rows}
          expandable={{
            expandedRowKeys: rows.filter((r) => r.bill && !folded.includes(r.bill.key)).map(rowKey),
            onExpand: (_, r) => r.bill && fold(r.bill.key),
            indentSize: 18,
          }}
          rowClassName={(r) => (r.bill ? 'bill-row' : r.inBill ? `bill-line-row${r.lastInBill ? ' last' : ''}` : '')}
          pagination={{ current: page, pageSize, total: entries.data?.total, onChange: setPage, showSizeChanger: false, hideOnSinglePage: compact }}
          onRow={(r) => ({ onClick: () => (r.bill ? fold(r.bill.key) : openRow(r)), style: { cursor: 'pointer' } })}
          locale={{ emptyText: <Tooltip title="Saved entries will show here">Nothing here yet</Tooltip> }}
        />
      )}
      <EntryDrawer entryRef={open} onClose={() => setOpen(null)} />
    </>
  )
}
