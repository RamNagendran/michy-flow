import { useNavigate } from 'react-router-dom'
import { Table } from 'antd'
import { CompaniesTotalCard, CompanyBadge, CompanyCard, StockFigure } from '../../components/CompanyCards'
import ExportButton from '../../components/ExportButton'
import MobileList from '../../components/MobileList'
import { Formula, PageHeader, SectionTitle } from '../../components/ui'
import { itemName, itemColor } from '../../data/catalog'
import { useCompanyData } from '../../hooks/useCompanyData'
import { useIsMobile } from '../../hooks/useIsMobile'
import type { CompanyRef } from '../../types/auth'
import type { StockLine, StockSection } from '../../types/entries'
import { formatINRShort, formatKg, formatQty } from '../../utils/format'
import { periodLabels } from '../../utils/period'
import { sheet } from '../../utils/excel'
import { stockSheet } from '../../utils/reportSheets'
import { activeLines } from '../../utils/stock'

const zero: StockLine = { item: '', grade: 'A', unit: 'kg', counted_adjustment: 0, wastage_adjustment: 0, provisional: { in_qty: 0, out_qty: 0, balance: 0 }, confirmed: { in_qty: 0, out_qty: 0, balance: 0 } }
const dot = (item: string) => <span className="legend-dot" style={{ background: itemColor(item) }} />

/** Items down the side, companies across the top, each cell "in stock (finalised)". */
function Matrix({ items, companies, lineFor, total }: { items: string[]; companies: CompanyRef[]; lineFor: (c: CompanyRef, item: string) => StockLine; total: (item: string) => StockLine }) {
  return (
    <Table
      scroll={{ x: 'max-content' }}
      pagination={false}
      rowKey={(i) => i}
      dataSource={items}
      columns={[
        { title: 'Item', render: (_, i) => <span style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700 }}>{dot(i)}{itemName(i)}</span> },
        ...companies.map((c) => ({ title: c.name, align: 'right' as const, render: (_: unknown, i: string) => <StockFigure line={lineFor(c, i)} /> })),
        ...(companies.length > 1 ? [{ title: 'All companies', align: 'right' as const, render: (_: unknown, i: string) => <StockFigure line={total(i)} /> }] : []),
      ]}
    />
  )
}

export default function StockOverview() {
  const navigate = useNavigate()
  const mobile = useIsMobile()
  const { scope, period, stocks, raw, output, books, summaries, isLoading } = useCompanyData()
  const several = scope.length > 1
  const find = (lines: StockLine[] | undefined, item: string) => lines?.find((l) => l.item === item) ?? zero
  // The server sends each company type's items; keep the ones anybody in view has touched.
  const touched = (lines: StockLine[]) => lines.filter((l) => l.provisional.in_qty || l.provisional.out_qty).map((l) => l.item)
  const rawItems = touched(raw)
  const bookItems = touched(books)
  const products = output.map((l) => l.item)
  const matrix = (section: StockSection, items: string[], all: StockLine[]) => (
    <div className="surface table-card">
      <Matrix items={items} companies={scope} lineFor={(c, i) => find(stocks.get(c.id)?.[section], i)} total={(i) => find(all, i)} />
    </div>
  )

  return (
    <div className="page">
      <PageHeader
        title="Stock by company"
        subtitle="Stock is kept separately for each grade. Oil is in litres. The big number is what the Manager has approved. The small number is what Finance has also approved."
        extra={
          <ExportButton
            name="Stock"
            loading={isLoading}
            filters={[
              ['Stock', 'As of today. The dates do not change it.'],
              ['Movement dates', periodLabels[period]],
            ]}
            build={() => [
              stockSheet('Grade A raw material', activeLines(raw)),
              stockSheet('Grade A output', output),
              ...(bookItems.length ? [stockSheet('Grade C', activeLines(books))] : []),
              sheet('Movement', scope.flatMap((c) => (summaries.has(c.id) ? [{ name: c.name, s: summaries.get(c.id)! }] : [])), [
                { title: 'Company', value: (c) => c.name },
                { title: 'Grade A purchases (kg)', value: (c) => c.s.purchases.by_grade[0].qty_kg + c.s.purchases.by_grade[1].qty_kg, kind: 'qty' },
                { title: 'Grade B sold (kg)', value: (c) => c.s.sales.by_grade[1].qty_kg, kind: 'qty' },
                { title: 'Sent to production (kg)', value: (c) => c.s.production.input_kg, kind: 'qty' },
                { title: 'Output produced (kg)', value: (c) => c.s.production.output_kg, kind: 'qty' },
                { title: 'Wastage (kg)', value: (c) => c.s.production.wastage_kg, kind: 'qty' },
                { title: 'Purchase cost (₹)', value: (c) => c.s.purchases.amount, kind: 'money' },
              ]),
            ]}
          />
        }
      />

      <div className="grid grid-4 company-grid">
        {scope.map((c) => (
          <CompanyCard key={c.id} company={c} raw={stocks.get(c.id)?.raw} output={stocks.get(c.id)?.output} summary={summaries.get(c.id)} />
        ))}
        {several && <CompaniesTotalCard count={scope.length} raw={raw} output={output} />}
      </div>

      <SectionTitle title="Grade A · Raw material" />
      {matrix('raw', rawItems.length ? rawItems : raw.slice(0, 1).map((l) => l.item), raw)}

      <SectionTitle title="Grade A · Output" />
      {matrix('output', products, output)}

      <SectionTitle title="Grade C" />
      {bookItems.length ? matrix('books', bookItems, books) : <div className="surface muted" style={{ padding: 18 }}>No Grade C entries yet.</div>}

      <SectionTitle title="How output stock is worked out" hint={several ? 'All companies in view' : scope[0]?.name} />
      <div className="grid" style={{ gap: 12 }}>
        {output
          .filter((line) => line.item !== 'other')
          .map((line) => {
            const l = line.provisional
            return (
              <div key={line.item} className="surface formula-row">
                <div className="formula-row-name">
                  {dot(line.item)}
                  {itemName(line.item)}
                </div>
                <div style={{ flex: 1 }}>
                  <Formula
                    parts={[
                      { label: 'Produced', value: formatQty(l.in_qty, line.unit), kind: 'in' },
                      { op: '−', label: 'Sold', value: formatQty(l.out_qty, line.unit), kind: 'out' },
                      { op: '=', label: 'Available now', value: formatQty(l.balance, line.unit), kind: 'result' },
                    ]}
                  />
                </div>
              </div>
            )
          })}
      </div>

      {summaries.size > 0 && (
        <>
          <SectionTitle title="Movement" hint={periodLabels[period]} />
          <div className="surface table-card">
            {mobile ? (
              <MobileList
                rows={scope.filter((c) => summaries.has(c.id))}
                rowKey={(c) => c.id}
                card={(c) => {
                  const s = summaries.get(c.id)!
                  return {
                    title: (
                      <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <CompanyBadge code={c.code} size={28} />
                        {c.name}
                      </span>
                    ),
                    extra: <span className="num strong">{formatINRShort(s.purchases.amount)}</span>,
                    lines: [
                      <span className="num">
                        Bought <b style={{ color: '#1f9d6b' }}>+{formatKg(s.purchases.by_grade[0].qty_kg + s.purchases.by_grade[1].qty_kg)}</b> Grade A
                      </span>,
                      <span className="num">
                        Sold as bought (Grade B) <b style={{ color: '#D82E54' }}>−{formatKg(s.sales.by_grade[1].qty_kg)}</b>
                      </span>,
                      <span className="num">
                        Sent to production <b style={{ color: '#D82E54' }}>−{formatKg(s.production.input_kg)}</b>
                      </span>,
                      <span className="num">
                        Output <b>{formatKg(s.production.output_kg)}</b> · wastage {formatKg(s.production.wastage_kg)}
                      </span>,
                    ],
                    onClick: () => navigate(`/companies/${c.id}`),
                  }
                }}
              />
            ) : (
              <Table
                scroll={{ x: 'max-content' }}
                pagination={false}
                rowKey="id"
                dataSource={scope.filter((c) => summaries.has(c.id))}
                onRow={(c) => ({ onClick: () => navigate(`/companies/${c.id}`), style: { cursor: 'pointer' } })}
                columns={[
                  {
                    title: 'Company',
                    render: (_, c) => (
                      <span style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <CompanyBadge code={c.code} size={30} />
                        <b>{c.name}</b>
                      </span>
                    ),
                  },
                  { title: 'Grade A purchases', align: 'right', render: (_, c) => <span className="num" style={{ color: '#1f9d6b', fontWeight: 700 }}>+{formatKg(summaries.get(c.id)!.purchases.by_grade[0].qty_kg + summaries.get(c.id)!.purchases.by_grade[1].qty_kg)}</span> },
                  { title: 'Grade B sold', align: 'right', render: (_, c) => <span className="num" style={{ color: '#D82E54', fontWeight: 700 }}>−{formatKg(summaries.get(c.id)!.sales.by_grade[1].qty_kg)}</span> },
                  { title: 'Sent to production', align: 'right', render: (_, c) => <span className="num" style={{ color: '#D82E54', fontWeight: 700 }}>−{formatKg(summaries.get(c.id)!.production.input_kg)}</span> },
                  { title: 'Output produced', align: 'right', render: (_, c) => <span className="num" style={{ fontWeight: 700 }}>{formatKg(summaries.get(c.id)!.production.output_kg)}</span> },
                  { title: 'Wastage', align: 'right', render: (_, c) => <span className="num">{formatKg(summaries.get(c.id)!.production.wastage_kg)}</span> },
                  { title: 'Purchase cost', align: 'right', render: (_, c) => <span className="num" style={{ fontWeight: 700 }}>{formatINRShort(summaries.get(c.id)!.purchases.amount)}</span> },
                ]}
              />
            )}
          </div>
        </>
      )}
    </div>
  )
}
