import { useMemo } from 'react'
import OilKpiPanel from '../../components/charts/OilKpiPanel'
import { MoneyTrend, ProductionTrend } from '../../components/charts/TrendCharts'
import ExportButton from '../../components/ExportButton'
import { PageHeader, SectionTitle } from '../../components/ui'
import { companyItems, WASTAGE_ALERT_PCT } from '../../data/catalog'
import { useOilKpi, useProductionReport, useTrends } from '../../hooks/queries/reports'
import { useAccess } from '../../hooks/useAccess'
import { usePeriod } from '../../hooks/usePeriod'
import { useReportCompany } from '../../hooks/useReportCompany'
import type { TrendPoint } from '../../types/reports'
import { formatINRShort, formatPercent, formatKg } from '../../utils/format'
import { figures } from '../../utils/excel'
import { oilSheets, shiftSheet, trendSheet } from '../../utils/reportSheets'
import { bucketLabels } from '../../utils/period'
import ProductionEfficiency from './ProductionEfficiency'

function Tile({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone?: string }) {
  return (
    <div className="surface stat-tile lift">
      <div className="label">{label}</div>
      <div className="value num" style={{ color: tone }}>
        {value}
      </div>
      {sub && <div className="sub">{sub}</div>}
    </div>
  )
}

/** Totals over the series, worked out once per data change. */
function totals(series: TrendPoint[]) {
  const t = series.reduce(
    (a, p) => ({
      sales: a.sales + p.sales_amount,
      purchases: a.purchases + p.purchase_amount,
      processed: a.processed + p.processed_kg,
      output: a.output + p.output_kg,
      wastage: a.wastage + p.wastage_kg,
    }),
    { sales: 0, purchases: 0, processed: 0, output: 0, wastage: 0 },
  )
  return { ...t, wastagePct: t.processed ? (t.wastage / t.processed) * 100 : 0 }
}

/** Trends for the header's company, the oil KPI for the CEO and Managers, and shift efficiency. */
export default function Reports() {
  const { scope, can } = useAccess()
  const { label, range, subtitle } = usePeriod()
  const ids = useMemo(() => scope.filter((c) => can('view_all_entries', c.id)).map((c) => c.id), [scope, can])
  // Oil only for companies that make it, and only for people allowed to see the KPI.
  const oilIds = useMemo(() => scope.filter((c) => can('view_oil_kpi', c.id) && companyItems(c).outputs.some((o) => o.id === 'oil')).map((c) => c.id), [scope, can])
  const trends = useTrends(ids, range)
  const oil = useOilKpi(oilIds, range)
  const plant = useReportCompany('view_all_entries')
  const shifts = useProductionReport(plant.company?.id, range)
  const t = useMemo(() => totals(trends.series), [trends.series])

  return (
    <div className="page">
      <PageHeader
        title="Reports"
        subtitle={`${label} · ${subtitle} · ${scope[0]?.name ?? ''}`}
        extra={
          <ExportButton
            name="Reports"
            loading={trends.isLoading || trends.isRefreshing || oil.isLoading || oil.isRefreshing || shifts.isLoading || shifts.isPlaceholderData}
            filters={[
              ['Dates', `${label} (${subtitle})`],
              ['Grouped', bucketLabels[trends.bucket]],
            ]}
            build={() => [
              figures('Summary', [
                ['Sales (₹)', t.sales, 'money'],
                ['Purchases (₹)', t.purchases, 'money'],
                ['Processed (kg)', t.processed, 'qty'],
                ['Output (kg)', t.output, 'qty'],
                ['Wastage (kg)', t.wastage, 'qty'],
                ['Wastage %', t.wastagePct, 'percent'],
              ]),
              trendSheet(trends.series),
              ...oilSheets(oil.kpi),
              shiftSheet(shifts.data?.by_shift ?? []),
            ]}
          />
        }
      />

      <div className="grid grid-4 stagger">
        <Tile label="Sales" value={formatINRShort(t.sales)} />
        <Tile label="Purchases" value={formatINRShort(t.purchases)} />
        <Tile label="Processed" value={formatKg(t.processed)} sub={`${formatKg(t.output)} came out`} />
        <Tile
          label="Wastage"
          value={formatPercent(t.wastagePct, 2)}
          sub={`${formatKg(t.wastage)} missing · limit ${WASTAGE_ALERT_PCT}%`}
          tone={t.wastagePct > WASTAGE_ALERT_PCT ? '#D4380D' : undefined}
        />
      </div>

      <div className="grid grid-2" style={{ marginTop: 16 }}>
        <MoneyTrend series={trends.series} bucket={trends.bucket} loading={trends.isLoading} refreshing={trends.isRefreshing} />
        <ProductionTrend series={trends.series} bucket={trends.bucket} loading={trends.isLoading} refreshing={trends.isRefreshing} />
      </div>

      {oilIds.length > 0 && (
        <>
          <OilKpiPanel kpi={oil.kpi} bucket={trends.bucket} loading={oil.isLoading} refreshing={oil.isRefreshing} />
        </>
      )}

      {plant.company && (
        <>
          <SectionTitle title="Production efficiency" hint="3 shifts a day" />
          <ProductionEfficiency companyId={plant.company.id} range={range} />
        </>
      )}
    </div>
  )
}
