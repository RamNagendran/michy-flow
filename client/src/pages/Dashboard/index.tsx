import { useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import { Alert, Button, Empty, Timeline } from 'antd'
import { CalendarOutlined, ExperimentOutlined, RightOutlined, RiseOutlined, ShopOutlined, ShoppingCartOutlined } from '@ant-design/icons'
import dayjs from 'dayjs'
import { HintButton, KpiCard, PageHeader, SectionTitle } from '../../components/ui'
import { statusMeta } from '../../utils/entryStatus'
import { companyItems, itemName, processOf } from '../../data/catalog'
import ExportButton from '../../components/ExportButton'
import { CompanyBadge } from '../../components/CompanyCards'
import OilKpiPanel from '../../components/charts/OilKpiPanel'
import { useOilKpi, useTradeAnalysis, useTrends } from '../../hooks/queries/reports'
import { useEntries } from '../../hooks/queries/entries'
import { useAccess } from '../../hooks/useAccess'
import { useAuth } from '../../hooks/useAuth'
import { useChartGrouping } from '../../hooks/useChartGrouping'
import { useCompanyData } from '../../hooks/useCompanyData'
import { useQueueCounts } from '../../hooks/useQueueCounts'
import { brand, seriesColors } from '../../styles/theme'
import { formatDateShort, formatINRShort, formatPercent, formatKg, formatQty } from '../../utils/format'
import { bucketFor, bucketLabels, periodLabels, rangeSubtitle } from '../../utils/period'
import { gradeSheet, itemTotalsSheet, oilSheets, producedSheet, stockSheet, summarySheet, trendSheet } from '../../utils/reportSheets'
import { firstName } from '../../utils/user'
import DashboardCharts from './DashboardCharts'
import StockNow from './StockNow'
import TradeAnalysis from './TradeAnalysis'

function RecentEntries({ companyIds }: { companyIds: number[] }) {
  const recent = useEntries({ company_id: companyIds, page_size: 7 })
  return (
    <div className="surface" style={{ padding: '20px 22px' }}>
      <div className="strong" style={{ fontSize: 16 }}>
        Latest entries
      </div>
      {recent.data?.items.length ? (
        <Timeline
          style={{ marginTop: 18 }}
          items={recent.data.items.map((r) => ({
            color: r.type === 'purchase' ? seriesColors.purchase : r.type === 'sale' ? brand.primary : '#3a3f47',
            title: (
              <span className="faint" style={{ fontSize: 12 }}>
                {formatDateShort(r.entry_date)} · {r.ref_no}
              </span>
            ),
            content: (
              <div style={{ marginTop: -2 }}>
                <div style={{ fontWeight: 700, fontSize: 13.5 }}>
                  {r.type === 'purchase' ? 'Purchase' : r.type === 'sale' ? 'Sale' : 'Production'} · {itemName(r.item)}
                </div>
                <div className="muted num" style={{ fontSize: 12.5 }}>
                  {formatQty(r.qty, r.unit)} · {r.company_name}
                  {r.amount !== null && ` · ${formatINRShort(r.amount)}`} · <b>{statusMeta[r.status].label}</b>
                </div>
              </div>
            ),
          }))}
        />
      ) : (
        <Empty style={{ marginTop: 24 }} description="No entries yet" />
      )}
    </div>
  )
}

export default function Dashboard() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const { activeAccess, can } = useAccess()
  const { scope, period, range, total: t, raw, output, isLoading } = useCompanyData()
  // The one company every figure below belongs to.
  const company = activeAccess?.company
  // The header period's buying and selling, for stock values and "vs before" (the analysis below starts from the same figures).
  const financeIds = useMemo(() => scope.filter((c) => can('view_finance', c.id)).map((c) => c.id), [scope, can])
  const tradeBase = { range, bucket: bucketFor(range), grades: ['A' as const, 'B' as const] }
  const bought = useTradeAnalysis(financeIds, { ...tradeBase, side: 'purchase' }).view
  const sold = useTradeAnalysis(financeIds, { ...tradeBase, side: 'sale' }).view
  // "▲ 12% vs last period": the period of the same length just before.
  const change = (now: number, before: number | undefined) => (before ? `${now >= before ? '▲' : '▼'} ${formatPercent(Math.abs(((now - before) / before) * 100), 0)} vs last period` : 'this period')
  // CEO and Managers see the oil KPI for companies that make oil.
  const oilIds = useMemo(() => scope.filter((c) => can('view_oil_kpi', c.id) && companyItems(c).outputs.some((o) => o.id === 'oil')).map((c) => c.id), [scope, can])
  const oil = useOilKpi(oilIds, range)
  const grouping = useChartGrouping()
  // For the export: the same series the charts below show (shared, not asked for twice).
  const trendIds = useMemo(() => scope.filter((c) => can('view_all_entries', c.id)).map((c) => c.id), [scope, can])
  const trends = useTrends(trendIds, range, grouping.bucket)
  const hour = dayjs().hour()
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening'

  const margin = (t?.sales.amount ?? 0) - (t?.purchases.amount ?? 0)
  const marginPct = t?.sales.amount ? (margin / t.sales.amount) * 100 : 0
  // Only what waits on this person. The CEO never sees it. The Super Admin may act on the
  // Manager's and Finance's queues too, but the card shows only what is theirs alone.
  const queues = useQueueCounts()
  const superAdmin = user?.global_role === 'super_admin'
  const mine = superAdmin ? { ...queues, manager: 0, fromFinance: 0, finance: 0, toIncharge: 0, wastageEscalated: 0 } : queues
  const waiting = (
    [
      [mine.manager, 'new to approve'],
      [mine.fromFinance, 'sent back by Finance'],
      [mine.finance, 'approved by the Manager, waiting for you'],
      [mine.changes, 'change requests from the Manager'],
      [mine.toIncharge, 'sent back to you'],
      [mine.wastageToApprove, `month${mine.wastageToApprove === 1 ? '' : 's'} of wastage to approve`],
      [mine.wastageEscalated, `wastage question${mine.wastageEscalated === 1 ? '' : 's'} from the Super Admin`],
    ] as const
  ).filter(([n]) => n > 0)
  const mineTotal = waiting.reduce((a, [n]) => a + n, 0)
  const mineEntries = mine.manager + mine.fromFinance + mine.finance + mine.changes + mine.toIncharge
  const showQueue = user?.global_role !== 'ceo' && mineTotal > 0


  return (
    <div className="page">
      <PageHeader
        eyebrow={dayjs().format('dddd, D MMMM YYYY')}
        title={`${greeting}, ${firstName(user)}`}
        subtitle={
          company && (
            <div className="company-strip">
              <div className="company-strip-main">
                <CompanyBadge code={company.code} size={40} />
                <div style={{ minWidth: 0 }}>
                  <div className="company-strip-name">{company.name}</div>
                  <div className="company-strip-meta">{[processOf(company.category).name, company.city].filter(Boolean).join(' · ')}</div>
                </div>
              </div>
              <div className="company-strip-period">
                <CalendarOutlined />
                <div>
                  {periodLabels[period]}
                  <small>{rangeSubtitle(range)}</small>
                </div>
              </div>
            </div>
          )
        }
        extra={
          <ExportButton
            name="Dashboard"
            loading={isLoading || !t || trends.isLoading || trends.isRefreshing || oil.isLoading || oil.isRefreshing}
            filters={[
              ['Dates', `${periodLabels[period]} (${rangeSubtitle(range)})`],
              ['Grouped', bucketLabels[grouping.bucket]],
              ['Stock', 'As of today. The dates do not change it.'],
            ]}
            build={() =>
              t
                ? [
                    summarySheet(t),
                    stockSheet('Stock · raw material', raw),
                    stockSheet('Stock · ready to sell', output),
                    trendSheet(trends.series),
                    itemTotalsSheet('Purchases by item', t.purchases),
                    itemTotalsSheet('Sales by item', t.sales),
                    producedSheet(t),
                    gradeSheet(t),
                    ...oilSheets(oil.kpi),
                  ]
                : []
            }
          />
        }
      />

      {showQueue && (
        <Alert
          type={mine.changes || mine.fromFinance || mine.toIncharge || mine.wastageEscalated ? 'error' : 'warning'}
          showIcon
          style={{ marginBottom: 16, borderRadius: 12 }}
          title={`${mineTotal} ${mineTotal === 1 ? 'item waits' : 'items wait'} for you`}
          description={waiting.map(([n, what]) => `${n} ${what}`).join(' · ')}
          action={
            <Button onClick={() => navigate(mineEntries ? '/review' : '/wastage')}>
              {mineEntries ? 'Open approvals' : 'Open wastage'} <RightOutlined />
            </Button>
          }
        />
      )}

      <StockNow purchases={bought} sales={sold} />

      <SectionTitle
        title="Money"
        hint={`${periodLabels[period].toLowerCase()} · ${rangeSubtitle(range)}`}
        extra={
          <HintButton title="How these are counted">
            <p>Every purchase, sale and production entry in these dates is counted, including ones still waiting for approval. Rejected entries are left out.</p>
            <p>"vs last period" compares with the same number of days just before.</p>
          </HintButton>
        }
      />
      <div className="grid grid-4">
        <KpiCard label="Purchases" value={formatINRShort(t?.purchases.amount ?? 0)} sub={bought ? change(bought.totals.amount, bought.previous.amount) : 'this period'} icon={<ShoppingCartOutlined />} tone={{ bg: '#eef4fb', fg: seriesColors.purchase }} onClick={() => navigate('/purchases')} />
        <KpiCard label="Sales" value={formatINRShort(t?.sales.amount ?? 0)} sub={sold ? change(sold.totals.amount, sold.previous.amount) : 'this period'} icon={<ShopOutlined />} tone={{ bg: brand.primarySoft, fg: brand.primary }} onClick={() => navigate('/sales')} />
        <KpiCard
          label="Sales minus purchases"
          value={formatINRShort(margin)}
          sub={`${formatPercent(marginPct, 0)} of sales`}
          icon={<RiseOutlined />}
          tone={{ bg: '#e6f5f3', fg: seriesColors.margin }}
          help="Labour, power and transport costs are not included."
          onClick={() => navigate('/finance')}
        />
        <KpiCard
          label="Produced"
          value={formatKg(t?.production.output_kg ?? 0)}
          sub={`${t?.production.count ?? 0} runs · used ${formatKg(t?.production.processed_kg ?? 0)} raw material`}
          icon={<ExperimentOutlined />}
          tone={{ bg: '#f1f2f5', fg: '#3a3f47' }}
          onClick={() => navigate('/production')}
        />
      </div>

      {oilIds.length > 0 && (
        <>
          <OilKpiPanel kpi={oil.kpi} bucket={bucketFor(range)} loading={oil.isLoading} refreshing={oil.isRefreshing} />
        </>
      )}

      {/* One filter bar sticks over both: the analysis and the production charts share "Chart by". */}
      <TradeAnalysis grouping={grouping}>
        <DashboardCharts bucket={grouping.bucket} />
      </TradeAnalysis>

      <div style={{ marginTop: 12 }}>
        <RecentEntries companyIds={scope.map((c) => c.id)} />
      </div>
    </div>
  )
}
