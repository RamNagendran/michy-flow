import { useNavigate } from 'react-router-dom'
import { useAccess } from '../../hooks/useAccess'
import { itemName } from '../../data/catalog'
import { gradeInfo } from '../../data/grades'
import type { EntryDetail } from '../../types/entries'
import { formatDate, formatINR, formatKg, formatKgFine, formatQty, formatRateIn } from '../../utils/format'
import SavedResult from '../SavedResult'
import { statusMeta } from '../../utils/entryStatus'

const listPath = { purchase: '/purchases', sale: '/sales', production: '/production' }
const what = { purchase: 'Purchase', sale: 'Sale', production: 'Production' }

/** The "saved" screen after any new entry, showing where it is in the approval flow. */
/** `also`: other grades saved with the same bill, each its own entry. */
export default function SavedEntry({ entry, also = [], again }: { entry: EntryDetail; also?: EntryDetail[]; again: () => void }) {
  const navigate = useNavigate()
  const access = useAccess()
  const lines: [string, string][] =
    entry.type === 'production'
      ? [
          ...entry.outputs.map((o) => [`${itemName(o.product)} produced`, formatQty(o.qty, o.unit)] as [string, string]),
          ['Products total', formatKg(entry.output_kg ?? 0)],
          [`Wastage (${(entry.wastage_pct ?? 0).toFixed(0)}%)`, formatKgFine(entry.wastage_kg ?? 0)],
          ...(entry.returned_kg ? ([['Returned to stock', formatKg(entry.returned_kg)]] as [string, string][]) : []),
          ...(entry.materials.length > 1
            ? [['Taken out of stock', formatKg(entry.processed_kg ?? entry.qty)] as [string, string], ...entry.materials.map((m) => [`· ${itemName(m.material)}`, formatKg(m.kg)] as [string, string])]
            : [['Taken out of stock', `${formatKg(entry.processed_kg ?? entry.qty)} · ${itemName(entry.item)}`] as [string, string]]),
        ]
      : [
          [entry.type === 'sale' ? 'Buyer' : 'Supplier', entry.party_name ?? '—'],
          ['Bill', `${entry.invoice_no} · ${formatDate(entry.entry_date)}`],
          ...(also.length
            ? [entry, ...also].map((e) => [`${e.ref_no} · ${gradeInfo(e.grade).name}`, `${formatQty(e.qty, e.unit)} · ${formatINR(e.amount ?? 0)}`] as [string, string])
            : ([
                ['Quantity × rate', `${formatQty(entry.qty, entry.unit)} × ${formatRateIn(entry.rate ?? 0, entry.unit)}`],
                ['Value', formatINR(entry.amount ?? 0)],
              ] as [string, string][])),
        ]
  const next = 'The Manager checks it next. Then Finance gives the final approval.'
  return (
    <SavedResult
      title={also.length ? `${also.length + 1} purchases saved, one per grade` : `${what[entry.type]} saved`}
      subtitle={
        <>
          Status: <b>{statusMeta[entry.status].label}</b>. {next}
        </>
      }
      refId={entry.ref_no}
      lines={lines}
      effects={[
        <>Goes into stock when the Manager approves it</>,
        <>Becomes final when Finance approves it</>,
      ]}
      actions={[
        { label: `Record another`, onClick: again, primary: true },
        ...(access.can('view_stock', entry.company_id) ? [{ label: 'View company', onClick: () => navigate(`/companies/${entry.company_id}`) }] : []),
        { label: `All ${what[entry.type].toLowerCase()}${entry.type === 'production' ? '' : 's'}`, onClick: () => navigate(listPath[entry.type]) },
      ]}
    />
  )
}
