import { itemName, processOf, type CatalogItemRow, type CompanyTypeRow } from '../../data/catalog'
import type { Company, ManagedUser } from '../../types/auth'
import { sheet } from '../../utils/excel'
import { companyRoleLabel, dutyLabel, globalRoleLabel } from '../../utils/permissions'

const accessText = (u: ManagedUser) =>
  u.global_role
    ? `${globalRoleLabel[u.global_role]} (all companies)`
    : u.memberships.map((m) => `${companyRoleLabel[m.role]}, ${m.company.name}${m.duties.length ? ` (${m.duties.map((d) => dutyLabel[d]).join(', ')})` : ''}`).join('; ') || 'No access yet'

export const userSheet = (rows: ManagedUser[]) =>
  sheet('People', rows, [
    { title: 'Name', value: (u) => u.full_name },
    { title: 'Email', value: (u) => u.email },
    { title: 'Mobile', value: (u) => (u.phone ? `+91 ${u.phone}` : 'Not added yet') },
    { title: 'Access', value: accessText },
    { title: 'Status', value: (u) => (!u.is_active ? 'Deactivated' : u.must_change_password ? 'Awaiting first sign-in' : 'Active') },
    { title: 'Last sign-in', value: (u) => u.last_login_at, kind: 'datetime' },
    { title: 'Added on', value: (u) => u.created_at, kind: 'date' },
  ])

const list = (ids: string[]) => ids.map(itemName).join(', ')

export const companySheet = (rows: Company[]) =>
  sheet('Companies', rows, [
    { title: 'Code', value: (c) => c.code },
    { title: 'Company', value: (c) => c.name },
    { title: 'Company type', value: (c) => processOf(c.category).name },
    { title: 'City', value: (c) => c.city },
    { title: 'GST number', value: (c) => c.gstin },
    { title: 'Processes', value: (c) => list(c.input_items) },
    { title: 'Makes', value: (c) => list(c.output_items) },
    { title: 'Stock check every (months)', value: (c) => c.stock_check_months, kind: 'count' },
    { title: 'Status', value: (c) => (c.is_active ? 'Active' : 'Inactive') },
  ])

export const typeSheet = (rows: CompanyTypeRow[]) =>
  sheet('Company types', rows, [
    { title: 'Company type', value: (t) => t.name },
    { title: 'Example', value: (t) => t.example },
    { title: 'Processes', value: (t) => list(t.input_items) },
    { title: 'Makes', value: (t) => list(t.output_items) },
    { title: 'Companies', value: (t) => t.companies, kind: 'count' },
  ])

export const itemSheet = (rows: CatalogItemRow[]) =>
  sheet('Items', rows, [
    { title: 'Item', value: (i) => i.name },
    { title: 'Description', value: (i) => i.description },
    { title: 'Kind', value: (i) => (i.kind === 'material' ? 'INPUT (RM)' : 'OUTPUT (FG)') },
    { title: 'Measured in', value: (i) => (i.unit === 'L' ? 'litres' : 'kg') },
    { title: 'kg per litre', value: (i) => i.kg_per_litre, kind: 'qty' },
    { title: 'Stock', value: (i) => (i.stocked ? 'Goes to stock' : 'Only recorded') },
  ])
