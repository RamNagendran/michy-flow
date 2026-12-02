import { useState } from 'react'
import dayjs from 'dayjs'
import { api } from '../services/api'
import { API_ROUTES } from '../utils/apiRoutes'
import { saveExcel, type ExcelInfo, type ExcelSheet } from '../utils/excel'
import { useAccess } from './useAccess'
import { useAuth } from './useAuth'
import { useNotify } from './useNotify'

export interface ExportSpec {
  /** File name, and what the audit trail shows. */
  name: string
  /** Builds the sheets when the button is pressed, from what the filters show. */
  build: () => ExcelSheet[] | Promise<ExcelSheet[]>
  /** The filters in use. */
  filters?: ExcelInfo
  /** A page about the whole organisation (audit, settings), not the header's company. */
  allCompanies?: boolean
}

/** Export to Excel, for everyone except in-charges. The server checks the same and records each export. */
export function useExport({ name, build, filters = [], allCompanies }: ExportSpec) {
  const { user } = useAuth()
  const { can, isGlobal, activeAccess } = useAccess()
  const notify = useNotify()
  const [busy, setBusy] = useState(false)
  const company = allCompanies ? undefined : activeAccess?.company
  const allowed = allCompanies ? isGlobal : !!company && can('view_all_entries', company.id)

  const run = async () => {
    setBusy(true)
    try {
      const sheets = await build()
      const rows = sheets.reduce((n, s) => n + s.rows.length, 0)
      if (!rows) {
        notify.warning('Nothing to export', 'There is no data for the filters you picked.')
        return
      }
      const used = filters.filter(([, v]) => !!v)
      const text = used.map(([k, v]) => `${k}: ${v}`).join(' · ')
      // Recorded first: a file never leaves without its line in the audit trail.
      await api.post(API_ROUTES.exports, { name, rows, filters: text.slice(0, 1000), company_id: company?.id ?? null })
      await saveExcel(allCompanies ? name : `${company!.code} ${name}`, sheets, [
        ['Report', name],
        ['Company', company?.name ?? 'All companies'],
        ...used,
        ['Exported on', dayjs().format('DD MMM YYYY, hh:mm A')],
        ['Exported by', user?.full_name],
      ])
    } catch (err) {
      notify.error(err, 'Could not export')
    } finally {
      setBusy(false)
    }
  }
  return { allowed, busy, run }
}
