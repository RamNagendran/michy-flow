import { useMemo, useState } from 'react'
import { App, Avatar, Button, Dropdown, Input, Select, Table, Tag, Tooltip } from 'antd'
import { KeyOutlined, LockOutlined, MobileOutlined, MoreOutlined, PlusOutlined, SafetyOutlined, SearchOutlined, StopOutlined, CheckCircleOutlined, UnlockOutlined } from '@ant-design/icons'
import ExportButton from '../../components/ExportButton'
import { FilterButton, FilterChips, FilterField, FilterSheet, type FilterChip } from '../../components/FilterSheet'
import MobileList from '../../components/MobileList'
import { useCompanies } from '../../hooks/queries/companies'
import { useResetPassword, useUpdateUser, useUsers } from '../../hooks/queries/users'
import { useAuth } from '../../hooks/useAuth'
import { useIsMobile } from '../../hooks/useIsMobile'
import type { CompanyRole, GlobalRole, ManagedUser, UserWithPassword } from '../../types/auth'
import { formatDate } from '../../utils/format'
import { companyRoleLabel, dutyLabel, globalRoleLabel, MATRIX_COLUMNS, roleColor } from '../../utils/permissions'
import { initials, roleLabel } from '../../utils/user'
import { userSheet } from './settingsSheets'
import TemporaryPasswordModal from './TemporaryPasswordModal'
import EditMobileModal from './EditMobileModal'
import UserFormModal from './UserFormModal'

type Sort = 'name' | 'recent' | 'oldest'

const SORTS: { value: Sort; label: string }[] = [
  { value: 'name', label: 'Sort: name' },
  { value: 'recent', label: 'Sort: last sign-in, newest' },
  { value: 'oldest', label: 'Sort: last sign-in, oldest' },
]

/** Super Admin and CEO see every company, so they match any company filter. */
const inCompany = (u: ManagedUser, companyId: number | undefined) => companyId === undefined || !!u.global_role || u.memberships.some((m) => m.company.id === companyId)

/** With a company picked, the role must be held in that company. */
const hasRole = (u: ManagedUser, role: GlobalRole | CompanyRole | undefined, companyId: number | undefined) =>
  role === undefined || u.global_role === role || u.memberships.some((m) => m.role === role && (companyId === undefined || m.company.id === companyId))

/** Last sign-in, newest or oldest first; people who never signed in always go last. */
const bySignIn = (dir: 1 | -1) => (a: ManagedUser, b: ManagedUser) => {
  if (!a.last_login_at || !b.last_login_at) return a.last_login_at ? -1 : b.last_login_at ? 1 : 0
  return dir * a.last_login_at.localeCompare(b.last_login_at)
}

function AccessCell({ user }: { user: ManagedUser }) {
  if (user.global_role) {
    return (
      <Tag color={roleColor[user.global_role]} style={{ fontWeight: 700 }}>
        {globalRoleLabel[user.global_role]} · all companies
      </Tag>
    )
  }
  if (!user.memberships.length) return <span className="faint">No access yet</span>
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
      {user.memberships.map((m) => (
        <span key={m.company.id} style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          <Tag color={roleColor[m.role]} style={{ fontWeight: 700, marginInlineEnd: 0 }}>
            {companyRoleLabel[m.role]}
          </Tag>
          <b>{m.company.name}</b>
          {m.duties.length > 0 && <span className="faint">({m.duties.map((d) => dutyLabel[d]).join(', ')})</span>}
        </span>
      ))}
    </div>
  )
}

export default function UsersTab() {
  const { user: me } = useAuth()
  const { modal } = App.useApp()
  const users = useUsers()
  const companies = useCompanies()
  const update = useUpdateUser()
  const reset = useResetPassword()
  const [q, setQ] = useState('')
  const [companyId, setCompanyId] = useState<number>()
  const [role, setRole] = useState<GlobalRole | CompanyRole>()
  const [active, setActive] = useState<boolean>()
  const [sort, setSort] = useState<Sort>('name')
  const [editing, setEditing] = useState<ManagedUser | null>(null)
  const [editingMobile, setEditingMobile] = useState<ManagedUser | null>(null)
  const [adding, setAdding] = useState(false)
  const [password, setPassword] = useState<(UserWithPassword & { mailed?: boolean }) | null>(null)
  const mobile = useIsMobile()
  const [sheetOpen, setSheetOpen] = useState(false)

  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase()
    const list = (users.data ?? []).filter(
      (u) => (!needle || `${u.full_name} ${u.email} ${u.phone ?? ''}`.toLowerCase().includes(needle)) && inCompany(u, companyId) && hasRole(u, role, companyId) && (active === undefined || u.is_active === active),
    )
    return sort === 'name' ? list : [...list].sort(bySignIn(sort === 'recent' ? -1 : 1))
  }, [users.data, q, companyId, role, active, sort])

  const confirmReset = (u: ManagedUser) =>
    modal.confirm({
      title: `Reset ${u.full_name}'s password?`,
      content: 'They are signed out everywhere and get a new temporary password, which you will see once.',
      okText: 'Reset password',
      onOk: () => reset.mutateAsync(u.id).then(setPassword),
    })

  const confirmLoginCode = (u: ManagedUser) =>
    modal.confirm({
      title: u.login_otp_required ? `Stop asking ${u.full_name} for an SMS code at login?` : `Ask ${u.full_name} for an SMS code at every login?`,
      content: u.login_otp_required
        ? 'They will log in with email and password only.'
        : u.phone
          ? `After the password, a 6-digit code goes to +91 ${u.phone}. They must enter it to log in.`
          : 'They have no mobile number yet. At their next login they must add one and enter the SMS code.',
      okText: u.login_otp_required ? 'Turn off' : 'Turn on',
      onOk: () => update.mutateAsync({ id: u.id, body: { login_otp_required: !u.login_otp_required } }),
    })

  const confirmActive = (u: ManagedUser) =>
    modal.confirm({
      title: u.is_active ? `Deactivate ${u.full_name}?` : `Re-activate ${u.full_name}?`,
      content: u.is_active ? 'They are signed out at once and cannot sign in until re-activated. Their past entries stay.' : 'They can sign in again with their password.',
      okText: u.is_active ? 'Deactivate' : 'Re-activate',
      okButtonProps: { danger: u.is_active },
      onOk: () => update.mutateAsync({ id: u.id, body: { is_active: !u.is_active } }),
    })

  const person = (u: ManagedUser) => (
    <span style={{ display: 'flex', alignItems: 'center', gap: 12, opacity: u.is_active ? 1 : 0.55 }}>
      <Avatar style={{ background: roleColor[u.global_role ?? u.memberships[0]?.role ?? 'operator'], fontWeight: 700, flex: 'none' }}>{initials(u)}</Avatar>
      <span style={{ minWidth: 0 }}>
        <div style={{ fontWeight: 700 }}>
          {u.full_name} {u.id === me?.id && <Tag style={{ marginInlineStart: 4 }}>You</Tag>}
        </div>
        <div className="faint" style={{ fontSize: 12.5, fontWeight: 500, overflowWrap: 'anywhere' }}>
          {u.email}
        </div>
      </span>
    </span>
  )
  // People made before mobile login have none until they add it at their next sign-in.
  const mobileText = (u: ManagedUser) =>
    u.phone ? (
      <span style={{ whiteSpace: 'nowrap' }}>
        +91 {u.phone}
        {u.login_otp_required && (
          <Tooltip title="An SMS code is needed at every login">
            <Tag icon={<LockOutlined />} color="processing" style={{ marginInlineStart: 8 }}>
              SMS login
            </Tag>
          </Tooltip>
        )}
      </span>
    ) : (
      <Tooltip title="They will add and verify it at their next sign-in">
        <span className="faint">Not added yet</span>
      </Tooltip>
    )
  const statusTag = (u: ManagedUser) =>
    !u.is_active ? (
      <Tag>Deactivated</Tag>
    ) : u.must_change_password ? (
      <Tooltip title="Has not changed the temporary password yet">
        <Tag color="warning">Awaiting first sign-in</Tag>
      </Tooltip>
    ) : (
      <Tag color="success">Active</Tag>
    )
  const isSuperAdmin = me?.global_role === 'super_admin'
  const otpItem = (u: ManagedUser) =>
    u.login_otp_required ? { key: 'otp', icon: <UnlockOutlined />, label: 'Turn off SMS code at login' } : { key: 'otp', icon: <LockOutlined />, label: 'Turn on SMS code at login' }
  const userActions = (u: ManagedUser) =>
    // Your own access is changed by another Super Admin, so you cannot lock yourself out. Only the SMS code at login is yours to change, as Super Admin.
    u.id === me?.id && !isSuperAdmin ? null : (
      <Dropdown
        trigger={['click']}
        menu={{
          items:
            u.id === me?.id
              ? [otpItem(u)]
              : [
                  { key: 'access', icon: <SafetyOutlined />, label: 'Change access' },
                  { key: 'mobile', icon: <MobileOutlined />, label: 'Edit mobile number' },
                  ...(isSuperAdmin ? [otpItem(u)] : []),
                  { key: 'reset', icon: <KeyOutlined />, label: 'Reset password' },
                  { type: 'divider' as const },
                  u.is_active ? { key: 'active', icon: <StopOutlined />, label: 'Deactivate', danger: true } : { key: 'active', icon: <CheckCircleOutlined />, label: 'Re-activate' },
                ],
          onClick: ({ key }) => {
            if (key === 'access') setEditing(u)
            else if (key === 'mobile') setEditingMobile(u)
            else if (key === 'otp') confirmLoginCode(u)
            else if (key === 'reset') confirmReset(u)
            else confirmActive(u)
          },
        }}
      >
        <Button type="text" icon={<MoreOutlined />} aria-label={`Actions for ${u.full_name}`} />
      </Dropdown>
    )

  const search = <Input prefix={<SearchOutlined className="faint" />} placeholder="Search name, email or mobile" allowClear value={q} onChange={(e) => setQ(e.target.value)} style={mobile ? { flex: 1, minWidth: 0 } : { width: 240 }} />
  const companySelect = (width: number | string) => (
    <Select placeholder="All companies" allowClear showSearch optionFilterProp="label" value={companyId} onChange={setCompanyId} options={(companies.data ?? []).map((c) => ({ value: c.id, label: c.name }))} style={{ width }} />
  )
  const roleSelect = (width: number | string) => <Select placeholder="All roles" allowClear value={role} onChange={setRole} options={MATRIX_COLUMNS.map((r) => ({ value: r, label: roleLabel(r) }))} style={{ width }} />
  const activeSelect = (width: number | string) => (
    <Select
      placeholder="Active and inactive"
      allowClear
      value={active}
      onChange={setActive}
      options={[
        { value: true, label: 'Active' },
        { value: false, label: 'Inactive' },
      ]}
      style={{ width }}
    />
  )
  const sortSelect = (width: number | string) => <Select<Sort> value={sort} onChange={setSort} options={SORTS} style={{ width }} />
  const addButton = (
    <Button type="primary" icon={<PlusOutlined />} onClick={() => setAdding(true)} disabled={!companies.data} block={mobile}>
      Add a person
    </Button>
  )
  const exportButton = (
    <ExportButton
      name="People and access"
      allCompanies
      loading={!users.data}
      filters={[
        ['Only company', companies.data?.find((c) => c.id === companyId)?.name],
        ['Role', role && roleLabel(role)],
        ['Status', active === undefined ? null : active ? 'Active' : 'Inactive'],
        ['Search', q.trim()],
      ]}
      build={() => [userSheet(rows)]}
    />
  )
  // On a phone: filters in use as chips; the pickers themselves are in the sheet.
  const chips: FilterChip[] = [
    companyId !== undefined && { key: 'company', label: companies.data?.find((c) => c.id === companyId)?.name ?? 'Company', clear: () => setCompanyId(undefined) },
    role !== undefined && { key: 'role', label: roleLabel(role), clear: () => setRole(undefined) },
    active !== undefined && { key: 'active', label: active ? 'Active' : 'Inactive', clear: () => setActive(undefined) },
    sort !== 'name' && { key: 'sort', label: SORTS.find((x) => x.value === sort)!.label, clear: () => setSort('name') },
  ].filter((c) => !!c)
  const clearFilters = () => {
    setCompanyId(undefined)
    setRole(undefined)
    setActive(undefined)
    setSort('name')
  }

  return (
    <div>
      {mobile ? (
        <div style={{ display: 'grid', gap: 10, marginBottom: 12 }}>
          {addButton}
          {exportButton}
          <div className="m-filter-row">
            {search}
            <FilterButton label="Company & role" count={chips.length} onClick={() => setSheetOpen(true)} />
          </div>
          <FilterChips chips={chips} />
          <FilterSheet title="Company & role" open={sheetOpen} onClose={() => setSheetOpen(false)} onReset={clearFilters} canReset={chips.length > 0}>
            <FilterField label="Company">{companySelect('100%')}</FilterField>
            <FilterField label="Role">{roleSelect('100%')}</FilterField>
            <FilterField label="Status">{activeSelect('100%')}</FilterField>
            <FilterField label="Order">{sortSelect('100%')}</FilterField>
          </FilterSheet>
        </div>
      ) : (
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, marginBottom: 14, flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {search}
            {companySelect(180)}
            {roleSelect(140)}
            {activeSelect(170)}
            {sortSelect(210)}
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            {exportButton}
            {addButton}
          </div>
        </div>
      )}
      {mobile ? (
        <MobileList<ManagedUser>
          rows={users.isLoading ? undefined : rows}
          rowKey={(u) => u.id}
          loading={users.isLoading}
          emptyText="Nobody found"
          card={(u) => ({
            title: person(u),
            extra: userActions(u),
            lines: [
              mobileText(u),
              <AccessCell user={u} />,
              <span style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                {statusTag(u)}
                <span className="faint">Last sign-in {u.last_login_at ? formatDate(u.last_login_at) : '—'}</span>
              </span>,
            ],
          })}
        />
      ) : (
        <Table<ManagedUser>
          scroll={{ x: 'max-content' }}
          rowKey="id"
          loading={users.isLoading}
          pagination={{ pageSize: 20, hideOnSinglePage: true }}
          dataSource={rows}
          columns={[
            {
              title: 'Person',
              render: (_, u) => person(u),
            },
            { title: 'Mobile', render: (_, u) => mobileText(u) },
            { title: 'Access', render: (_, u) => <AccessCell user={u} /> },
            {
              title: 'Status',
              render: (_, u) => statusTag(u),
            },
            { title: 'Last sign-in', render: (_, u) => <span className="muted">{u.last_login_at ? formatDate(u.last_login_at) : '—'}</span> },
            {
              key: 'actions',
              align: 'right',
              render: (_, u) => userActions(u),
            },
          ]}
        />
      )}

      {(adding || editing) && (
        <UserFormModal
          key={editing?.id ?? 'new'}
          user={editing ?? undefined}
          companies={companies.data ?? []}
          onClose={() => {
            setAdding(false)
            setEditing(null)
          }}
          onCreated={(result) => {
            setAdding(false)
            setPassword({ ...result, mailed: true })
          }}
        />
      )}
      {editingMobile && <EditMobileModal user={editingMobile} onClose={() => setEditingMobile(null)} />}
      <TemporaryPasswordModal result={password} onClose={() => setPassword(null)} />
    </div>
  )
}
