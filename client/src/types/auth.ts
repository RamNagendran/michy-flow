import type { CompanyCategory } from '../data/catalog'

// Mirrors server/app/schemas/user.py, server/app/schemas/company.py and server/app/auth/permissions.py

export type GlobalRole = 'super_admin' | 'ceo'
export type CompanyRole = 'manager' | 'finance' | 'operator'
export type Duty = 'purchase' | 'sales' | 'production'

export type SystemPermission = 'manage_companies' | 'manage_users' | 'manage_config' | 'view_audit'

export type CompanyPermission =
  | 'view'
  | 'view_stock'
  | 'view_all_entries'
  | 'comment_entry'
  | 'enter_purchase'
  | 'enter_sales'
  | 'enter_production'
  | 'edit_entry'
  | 'reject_entry'
  | 'approve_entry'
  | 'verify_entry'
  | 'manage_parties'
  | 'manage_plant'
  | 'view_plant_analytics'
  | 'adjust_wastage'
  | 'count_stock'
  | 'approve_wastage'
  | 'manage_grades'
  | 'view_finance'
  | 'view_oil_kpi'

export interface Account {
  id: number
  name: string
}

export interface CompanyBrief {
  id: number
  code: string
  name: string
}

export interface Company extends CompanyBrief {
  city: string
  /** GST number. Bills uploaded for this company must show it. */
  gstin: string | null
  /** What the plant does: decides its raw material and products (data/catalog.ts). */
  category: CompanyCategory
  /** Inventory configuration: what this company processes and makes (set by the Super Admin). */
  input_items: string[]
  output_items: string[]
  /** This company's own kg per litre for litres items; items left out use the item's number. */
  kg_per_litre: Record<string, number>
  /** Months between the Super Admin's physical stock checks. */
  stock_check_months: 1 | 3
  is_active: boolean
}

export interface CompanyConfig {
  input_items: string[]
  output_items: string[]
  kg_per_litre: Record<string, number>
  stock_check_months: 1 | 3
}

/** What the signed-in person may do in one company, resolved by the server. */
export interface CompanyAccess {
  company: Company
  /** null when access comes from a global role (Super Admin / CEO). */
  role: CompanyRole | null
  duties: Duty[]
  permissions: CompanyPermission[]
}

interface UserBase {
  id: number
  email: string
  full_name: string
  /** 10-digit mobile; login codes go here by SMS. null only for people made before mobile login. */
  phone: string | null
  /** When on, every login needs an SMS code too. Off by default; set by whoever manages users. */
  login_otp_required: boolean
  global_role: GlobalRole | null
  is_active: boolean
  must_change_password: boolean
  last_login_at: string | null
  created_at: string
}

/** The signed-in person. */
export interface AuthUser extends UserBase {
  account_id: number
  account: Account
  system_permissions: SystemPermission[]
  companies: CompanyAccess[]
}

export interface Membership {
  company: CompanyBrief
  role: CompanyRole
  duties: Duty[]
}

/** A person as listed in Settings → Users. */
export interface ManagedUser extends UserBase {
  memberships: Membership[]
}

export interface MembershipInput {
  company_id: number
  role: CompanyRole
  duties: Duty[]
}

export interface AccessInput {
  global_role: GlobalRole | null
  memberships: MembershipInput[]
}

export interface UserCreateRequest extends AccessInput {
  email: string
  phone: string
  full_name: string
  /** The code mailed to the person. */
  email_otp: string
  /** The code sent to the person's mobile by SMS. */
  phone_otp: string
  login_otp_required: boolean
}

export interface UserUpdateRequest {
  full_name?: string
  is_active?: boolean
  phone?: string
  login_otp_required?: boolean
}

export interface UserWithPassword {
  user: ManagedUser
  temporary_password: string
}

export interface CompanyInput {
  category: CompanyCategory
  code: string
  name: string
  city: string
  gstin: string
  is_active?: boolean
}

export interface AuditLog {
  id: number
  actor_id: number | null
  actor_name: string | null
  company_id: number | null
  company_name: string | null
  action: string
  entity_type: string
  entity_id: number | null
  details: Record<string, unknown>
  ip_address: string | null
  created_at: string
}

export interface Paginated<T> {
  items: T[]
  total: number
  page: number
  page_size: number
}

export interface TokenResponse {
  access_token: string
  refresh_token: string
  token_type: 'bearer'
  expires_in: number
  user: AuthUser
}

export interface LoginRequest {
  email: string
  password: string
}

export interface SignupRequest {
  account_name: string
  full_name: string
  email: string
  phone: string
  password: string
  email_otp: string
  phone_otp: string
}

export interface SignupOtpRequest {
  email: string
  phone: string
  full_name: string
}

/**
 * Password was right. session set: no SMS code is needed for this person, they are signed in.
 * Otherwise the login finishes with an SMS code sent with ticket. needs_phone: no mobile yet, ask for one first.
 */
export interface LoginChallenge {
  session: TokenResponse | null
  ticket: string | null
  needs_phone: boolean
  phone_masked: string | null
  expires_in_minutes: number
  resend_after_seconds: number
}

export interface LoginSendCodeRequest {
  ticket: string
  /** Only when needs_phone: the mobile number being added. */
  phone?: string
}

export interface LoginVerifyRequest extends LoginSendCodeRequest {
  otp: string
}

export interface ForgotPasswordRequest {
  email: string
}

export interface ResetPasswordRequest {
  email: string
  email_otp: string
  phone_otp: string
  new_password: string
}

export interface SignupOtpResponse {
  expires_in_minutes: number
  resend_after_seconds: number
}

export interface ChangePasswordRequest {
  current_password: string
  new_password: string
}

/** The bits of a company most screens need. */
export type CompanyRef = Pick<Company, 'id' | 'code' | 'name' | 'city' | 'gstin' | 'category' | 'input_items' | 'output_items' | 'kg_per_litre'>
