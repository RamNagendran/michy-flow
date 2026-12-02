import type { AuditLog } from '../../types/auth'
import { sheet } from '../../utils/excel'
import { actionText, changeRows, otherFacts, recordText } from './auditText'

/** Old → new values, or the other facts saved with the row, as one text. */
function detailsText(log: AuditLog) {
  const changes = changeRows(log).map((c) => (c.from === undefined ? `${c.field}: ${c.to}` : `${c.field}: ${c.from} → ${c.to}`))
  const lines = changes.length ? changes : otherFacts(log).map(([k, v]) => `${k}: ${v}`)
  if (typeof log.details.comment === 'string' && log.details.comment) lines.push(`Comment: ${log.details.comment}`)
  return lines.join('; ')
}

export const auditSheet = (rows: AuditLog[]) =>
  sheet('Audit trail', rows, [
    { title: 'When', value: (l) => l.created_at, kind: 'datetime' },
    { title: 'Who', value: (l) => l.actor_name ?? 'Removed person' },
    { title: 'What', value: (l) => actionText(l.action)[0] },
    { title: 'On', value: recordText },
    { title: 'Company', value: (l) => l.company_name },
    { title: 'Details', value: detailsText },
    { title: 'IP address', value: (l) => l.ip_address },
  ])
