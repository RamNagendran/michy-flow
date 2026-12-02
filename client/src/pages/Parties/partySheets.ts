import type { Machine, Operator, Party } from '../../types/entries'
import { sheet } from '../../utils/excel'

const matches = (q: string, ...parts: (string | null)[]) => {
  const needle = q.trim().toLowerCase()
  return !needle || parts.join(' ').toLowerCase().includes(needle)
}
export const filterOperators = (list: Operator[] | undefined, q: string) => (list ?? []).filter((o) => matches(q, o.name, o.phone, o.email))
export const filterMachines = (list: Machine[] | undefined, q: string) => (list ?? []).filter((m) => matches(q, m.code, m.name))

const status = (r: { is_active: boolean }) => (r.is_active ? 'Active' : 'Inactive')

export const partySheet = (name: string, rows: Party[]) =>
  sheet(name, rows, [
    { title: 'Name', value: (p) => p.name },
    { title: 'GST number', value: (p) => (p.overseas ? 'Overseas (import)' : p.gstin) },
    { title: 'City', value: (p) => p.city },
    { title: 'Contact', value: (p) => p.contact_name },
    { title: 'Phone', value: (p) => p.phone },
    { title: 'Status', value: status },
  ])

export const operatorSheet = (rows: Operator[]) =>
  sheet('Operators', rows, [
    { title: 'Name', value: (o) => o.name },
    { title: 'Phone', value: (o) => o.phone },
    { title: 'Email', value: (o) => o.email },
    { title: 'Usual shift', value: (o) => (o.shift ? `Shift ${o.shift}` : null) },
    { title: 'Status', value: status },
  ])

export const machineSheet = (rows: Machine[]) =>
  sheet('Machines', rows, [
    { title: 'Machine number', value: (m) => m.code },
    { title: 'Name', value: (m) => m.name },
    { title: 'Status', value: status },
  ])
