export const APP_ROLES = ['member', 'champion', 'vip', 'assistant_coach', 'coach', 'head_coach', 'reception', 'scan_terminal', 'admin', 'super_admin'] as const
export type Role = (typeof APP_ROLES)[number]

export const MEMBER_LIKE_ROLES = ['member', 'champion', 'vip'] as const satisfies readonly Role[]
export const MEMBER_LIFETIME_ACCESS_ROLES = ['champion', 'vip'] as const satisfies readonly Role[]
export const STAFF_ROLES = ['reception', 'scan_terminal', 'assistant_coach', 'coach', 'head_coach', 'admin', 'super_admin'] as const satisfies readonly Role[]
export const FRONT_DESK_ROLES = ['reception', 'admin', 'super_admin'] as const satisfies readonly Role[]
export const SCAN_TERMINAL_ROLES = ['scan_terminal'] as const satisfies readonly Role[]
export const ADMIN_ROLES = ['admin', 'super_admin'] as const satisfies readonly Role[]
export const SUPER_ADMIN_ROLES = ['super_admin'] as const satisfies readonly Role[]
export const FINANCE_READ_ROLES = ['admin', 'super_admin'] as const satisfies readonly Role[]
export const FINANCE_ROLES = ['super_admin'] as const satisfies readonly Role[]
export const COACH_ROLES = ['coach', 'assistant_coach', 'head_coach'] as const satisfies readonly Role[]
export const LIFETIME_ACCESS_ROLES = ['assistant_coach', 'coach', 'head_coach', 'champion', 'vip'] as const satisfies readonly Role[]
export const NOTIFICATION_MANAGER_ROLES = ['head_coach', 'admin', 'super_admin'] as const satisfies readonly Role[]
export const NOTIFICATION_RECIPIENT_ROLES = ['member', 'champion', 'vip', 'assistant_coach', 'coach', 'head_coach'] as const satisfies readonly Role[]
export const STORE_CUSTOMER_ROLES = ['member', 'champion', 'vip', 'assistant_coach', 'coach', 'head_coach'] as const satisfies readonly Role[]
export const STORE_CATALOG_ADMIN_ROLES = ['reception', 'admin', 'super_admin'] as const satisfies readonly Role[]
export const STORE_DASHBOARD_ROLES = ['super_admin'] as const satisfies readonly Role[]
export const STORE_EXPENSE_ROLES = ['super_admin'] as const satisfies readonly Role[]
export const STORE_FUNDING_ROLES = ['super_admin'] as const satisfies readonly Role[]

export type NavIconKey =
  | 'home'
  | 'dashboard'
  | 'bell'
  | 'gift'
  | 'id'
  | 'scan'
  | 'users'
  | 'user-cog'
  | 'bag'
  | 'wallet'
  | 'calendar'
  | 'file-text'

export type NavMenuItem = { label: string; href: string; icon: NavIconKey }

type MenuByRole = Record<Role, NavMenuItem[]>

type CapabilityBlueprint = {
  key: string
  category: 'Core' | 'Front desk' | 'Finance' | 'Admin ops' | 'Store' | 'Comms'
  label: string
  description: string
  href?: string
  check: (role: Role) => boolean
}

export type PermissionAuditCapability = Omit<CapabilityBlueprint, 'check'> & {
  allowedRoles: Role[]
}

const APP_NAV_BY_ROLE: MenuByRole = {
  member: [
    { label: 'Notifications', href: '/notifications', icon: 'bell' },
    { label: 'Schedule', href: '/schedule', icon: 'calendar' },
    { label: 'My Profile', href: '/profile', icon: 'id' },
    { label: 'Private Coaching', href: '/private-coaching', icon: 'user-cog' },
    { label: 'Packages & Promos', href: '/packages-and-promos', icon: 'gift' },
    { label: 'Store', href: '/store', icon: 'bag' },
    { label: 'Contact Admin', href: '/contact', icon: 'user-cog' },
  ],
  champion: [
    { label: 'Notifications', href: '/notifications', icon: 'bell' },
    { label: 'Schedule', href: '/schedule', icon: 'calendar' },
    { label: 'My Profile', href: '/profile', icon: 'id' },
    { label: 'Private Coaching', href: '/private-coaching', icon: 'user-cog' },
    { label: 'Packages & Promos', href: '/packages-and-promos', icon: 'gift' },
    { label: 'Store', href: '/store', icon: 'bag' },
    { label: 'Contact Admin', href: '/contact', icon: 'user-cog' },
  ],
  vip: [
    { label: 'Notifications', href: '/notifications', icon: 'bell' },
    { label: 'Schedule', href: '/schedule', icon: 'calendar' },
    { label: 'My Profile', href: '/profile', icon: 'id' },
    { label: 'Private Coaching', href: '/private-coaching', icon: 'user-cog' },
    { label: 'Packages & Promos', href: '/packages-and-promos', icon: 'gift' },
    { label: 'Store', href: '/store', icon: 'bag' },
    { label: 'Contact Admin', href: '/contact', icon: 'user-cog' },
  ],
  assistant_coach: [
    { label: 'Coach Today', href: '/training-useful', icon: 'dashboard' },
    { label: 'Schedule Operations', href: '/schedule/operations', icon: 'calendar' },
    { label: 'Training Curriculum', href: '/coach-operations/curriculum', icon: 'file-text' },
    { label: 'Member Incidents', href: '/coach-operations/incidents', icon: 'file-text' },
    { label: 'Notifications', href: '/notifications', icon: 'bell' },
    { label: 'Schedule', href: '/schedule', icon: 'calendar' },
    { label: 'My Profile', href: '/profile', icon: 'id' },
    { label: 'Packages & Promos', href: '/packages-and-promos', icon: 'gift' },
    { label: 'Store', href: '/store', icon: 'bag' },
  ],
  coach: [
    { label: 'Coach Today', href: '/training-useful', icon: 'dashboard' },
    { label: 'Schedule Operations', href: '/schedule/operations', icon: 'calendar' },
    { label: 'Training Curriculum', href: '/coach-operations/curriculum', icon: 'file-text' },
    { label: 'Member Incidents', href: '/coach-operations/incidents', icon: 'file-text' },
    { label: 'Notifications', href: '/notifications', icon: 'bell' },
    { label: 'Schedule', href: '/schedule', icon: 'calendar' },
    { label: 'My Profile', href: '/profile', icon: 'id' },
    { label: 'Packages & Promos', href: '/packages-and-promos', icon: 'gift' },
    { label: 'Store', href: '/store', icon: 'bag' },
  ],
  head_coach: [
    { label: 'Coach Today', href: '/training-useful', icon: 'dashboard' },
    { label: 'Schedule Operations', href: '/schedule/operations', icon: 'calendar' },
    { label: 'Athletes', href: '/head-coach/athletes', icon: 'users' },
    { label: 'Belt Promotion Event', href: '/head-coach/belt-promotions', icon: 'calendar' },
    { label: 'Legal Consent Review', href: '/admin/legal-consent-remediation', icon: 'file-text' },
    { label: 'Training Curriculum', href: '/coach-operations/curriculum', icon: 'file-text' },
    { label: 'Member Incidents', href: '/coach-operations/incidents', icon: 'file-text' },
    { label: 'Private Coaching', href: '/head-coach/private-coaching', icon: 'user-cog' },
    { label: 'Notifications', href: '/notifications', icon: 'bell' },
    { label: 'Schedule', href: '/schedule', icon: 'calendar' },
    { label: 'My Profile', href: '/profile', icon: 'id' },
    { label: 'Packages & Promos', href: '/packages-and-promos', icon: 'gift' },
    { label: 'Store', href: '/store', icon: 'bag' },
  ],
  reception: [
    { label: 'Front Desk', href: '/reception', icon: 'dashboard' },
    { label: 'Registrations', href: '/reception/registrations', icon: 'id' },
    { label: 'Schedule', href: '/schedule', icon: 'calendar' },
    { label: 'Create Member', href: '/kiosk', icon: 'id' },
    { label: 'My Profile', href: '/profile', icon: 'id' },
    { label: 'Scan', href: '/scan', icon: 'scan' },
    { label: 'Members', href: '/members', icon: 'users' },
    { label: 'Inactive Accounts', href: '/admin/members/inactive', icon: 'users' },
    { label: 'Follow-up CRM', href: '/admin/crm', icon: 'users' },
    { label: 'Prospects', href: '/admin/prospects', icon: 'users' },
    { label: 'Visitors', href: '/admin/visitors', icon: 'users' },
    { label: 'Family Operations', href: '/admin/members/family-operations', icon: 'users' },
    { label: 'Legal Consent Review', href: '/admin/legal-consent-remediation', icon: 'file-text' },
    { label: 'Packages & Promos', href: '/packages-and-promos', icon: 'gift' },
    { label: 'Store Catalog', href: '/admin/store', icon: 'bag' },
  ],
  scan_terminal: [],
  admin: [
    { label: 'Dashboard', href: '/admin', icon: 'dashboard' },
    { label: 'Front Desk', href: '/reception', icon: 'dashboard' },
    { label: 'Registrations', href: '/reception/registrations', icon: 'id' },
    { label: 'Notifications', href: '/notifications', icon: 'bell' },
    { label: 'My Profile', href: '/profile', icon: 'id' },
    { label: 'Schedule', href: '/schedule', icon: 'calendar' },
    { label: 'Attendance', href: '/admin/attendance', icon: 'calendar' },
    { label: 'Scan Audit', href: '/admin/scan-audit', icon: 'file-text' },
    { label: 'Health Monitor', href: '/admin/health-monitor', icon: 'file-text' },
    { label: 'Packages & Promos', href: '/packages-and-promos', icon: 'gift' },
    { label: 'Create Member', href: '/kiosk', icon: 'id' },
    { label: 'Scan', href: '/scan', icon: 'scan' },
    { label: 'Members', href: '/members', icon: 'users' },
    { label: 'Inactive Accounts', href: '/admin/members/inactive', icon: 'users' },
    { label: 'Follow-up CRM', href: '/admin/crm', icon: 'users' },
    { label: 'Prospects', href: '/admin/prospects', icon: 'users' },
    { label: 'Visitors', href: '/admin/visitors', icon: 'users' },
    { label: 'Family Operations', href: '/admin/members/family-operations', icon: 'users' },
    { label: 'Legal Consent Review', href: '/admin/legal-consent-remediation', icon: 'file-text' },
    { label: 'Coaches', href: '/coaches', icon: 'user-cog' },
    { label: 'Store Catalog', href: '/admin/store', icon: 'bag' },
    { label: 'Invoices', href: '/invoices', icon: 'file-text' },
    { label: 'Payments', href: '/admin/payments', icon: 'file-text' },
    { label: 'Membership Refunds', href: '/admin/membership-refunds', icon: 'wallet' },
    { label: 'Outstanding Dues', href: '/admin/outstanding-dues', icon: 'wallet' },
    { label: 'Expenses', href: '/expenses', icon: 'wallet' },
    { label: 'Personal Funds', href: '/admin/personal-funds', icon: 'wallet' },
    { label: 'Other Income', href: '/admin/external-income', icon: 'wallet' },
    { label: 'Membership Activity', href: '/admin/membership-activity', icon: 'file-text' },
    { label: 'Expiring Soon', href: '/admin/expiring-soon', icon: 'bell' },
  ],
  super_admin: [
    { label: 'Home', href: '/', icon: 'home' },
    { label: 'Dashboard', href: '/admin', icon: 'dashboard' },
    { label: 'Front Desk', href: '/reception', icon: 'dashboard' },
    { label: 'Registrations', href: '/reception/registrations', icon: 'id' },
    { label: 'Notifications', href: '/notifications', icon: 'bell' },
    { label: 'My Profile', href: '/profile', icon: 'id' },
    { label: 'Schedule', href: '/schedule', icon: 'calendar' },
    { label: 'Attendance', href: '/admin/attendance', icon: 'calendar' },
    { label: 'Scan Audit', href: '/admin/scan-audit', icon: 'file-text' },
    { label: 'Health Monitor', href: '/admin/health-monitor', icon: 'file-text' },
    { label: 'Permissions Audit', href: '/admin/permissions-audit', icon: 'file-text' },
    { label: 'Packages & Promos', href: '/packages-and-promos', icon: 'gift' },
    { label: 'Create Member', href: '/kiosk', icon: 'id' },
    { label: 'Scan', href: '/scan', icon: 'scan' },
    { label: 'Members', href: '/members', icon: 'users' },
    { label: 'Inactive Accounts', href: '/admin/members/inactive', icon: 'users' },
    { label: 'Follow-up CRM', href: '/admin/crm', icon: 'users' },
    { label: 'Prospects', href: '/admin/prospects', icon: 'users' },
    { label: 'Visitors', href: '/admin/visitors', icon: 'users' },
    { label: 'Family Operations', href: '/admin/members/family-operations', icon: 'users' },
    { label: 'Legal Consent Review', href: '/admin/legal-consent-remediation', icon: 'file-text' },
    { label: 'Coaches', href: '/coaches', icon: 'user-cog' },
    { label: 'Schedule Operations', href: '/schedule/operations', icon: 'calendar' },
    { label: 'Belt Promotion Event', href: '/head-coach/belt-promotions', icon: 'calendar' },
    { label: 'Training Curriculum', href: '/coach-operations/curriculum', icon: 'file-text' },
    { label: 'Member Incidents', href: '/coach-operations/incidents', icon: 'file-text' },
    { label: 'Private Coaching', href: '/admin/private-coaching', icon: 'user-cog' },
    { label: 'Store', href: '/store', icon: 'bag' },
    { label: 'Store Admin', href: '/admin/store', icon: 'bag' },
    { label: 'Invoices', href: '/invoices', icon: 'file-text' },
    { label: 'Payments', href: '/admin/payments', icon: 'file-text' },
    { label: 'Banking', href: '/admin/banking', icon: 'wallet' },
    { label: 'Staff Payroll', href: '/admin/staff-payroll', icon: 'wallet' },
    { label: 'Financial Adjustments', href: '/admin/staff-payroll/financial-adjustments', icon: 'wallet' },
    { label: 'Membership Refunds', href: '/admin/membership-refunds', icon: 'wallet' },
    { label: 'Membership Renewals', href: '/admin/membership-renewal-requests', icon: 'calendar' },
    { label: 'Membership Upgrade Preview', href: '/admin/membership-upgrades', icon: 'calendar' },
    { label: 'Freeze Requests', href: '/admin/freeze-requests', icon: 'calendar' },
    { label: 'Cash Report', href: '/admin/cash-report', icon: 'wallet' },
    { label: 'Outstanding Dues', href: '/admin/outstanding-dues', icon: 'wallet' },
    { label: 'Membership Activity', href: '/admin/membership-activity', icon: 'file-text' },
    { label: 'Expiring Soon', href: '/admin/expiring-soon', icon: 'bell' },
    { label: 'Expenses', href: '/expenses', icon: 'wallet' },
    { label: 'Other Income', href: '/admin/external-income', icon: 'wallet' },
  ],
}

export function isRole(value: unknown): value is Role {
  return typeof value === 'string' && (APP_ROLES as readonly string[]).includes(value)
}

export function normalizeRole(value: unknown): Role {
  return isRole(value) ? value : 'member'
}

export function hasAnyRole(role: Role | null | undefined, allowed: readonly Role[]) {
  return !!role && allowed.includes(role)
}

export function isMemberLikeRole(role: Role | null | undefined) {
  return hasAnyRole(role, MEMBER_LIKE_ROLES)
}

export function hasLifetimeGymAccess(role: Role | null | undefined) {
  return hasAnyRole(role, LIFETIME_ACCESS_ROLES)
}

export function hasVisibleNotificationInbox(role: Role | null | undefined) {
  return hasAnyRole(role, NOTIFICATION_RECIPIENT_ROLES)
}

export function canAccessAdminDashboard(role: Role | null | undefined) {
  return hasAnyRole(role, ADMIN_ROLES)
}

export function canAccessMembersList(role: Role | null | undefined) {
  return hasAnyRole(role, FRONT_DESK_ROLES)
}

export function canAccessInactiveMembers(role: Role | null | undefined) {
  return hasAnyRole(role, FRONT_DESK_ROLES)
}

export function canOpenOtherMemberProfile(role: Role | null | undefined) {
  return canAccessMembersList(role) || role === 'coach' || role === 'head_coach'
}

export function canAccessCrm(role: Role | null | undefined) {
  return hasAnyRole(role, FRONT_DESK_ROLES)
}

export function canAccessProspects(role: Role | null | undefined) {
  return hasAnyRole(role, FRONT_DESK_ROLES)
}

export function canManageProspects(role: Role | null | undefined) {
  return hasAnyRole(role, FRONT_DESK_ROLES)
}

export function canImportProspects(role: Role | null | undefined) {
  return hasAnyRole(role, SUPER_ADMIN_ROLES)
}

export function canAccessReceptionDesk(role: Role | null | undefined) {
  return hasAnyRole(role, FRONT_DESK_ROLES)
}

export function canAccessMemberProfile(
  role: Role | null | undefined,
  args: { viewerUserId: string | null | undefined; targetUserId: string | null | undefined; targetRole?: Role | null | undefined },
) {
  if (!role) return false
  const isSelf = !!args.viewerUserId && !!args.targetUserId && args.viewerUserId === args.targetUserId
  if (isSelf) return true
  if (canAccessMembersList(role)) return true

  const normalizedTargetRole = normalizeRole(args.targetRole ?? 'member')

  if (role === 'coach') return isMemberLikeRole(normalizedTargetRole)
  if (role === 'head_coach') {
    return normalizedTargetRole === 'member'
      || normalizedTargetRole === 'champion'
      || normalizedTargetRole === 'vip'
      || normalizedTargetRole === 'assistant_coach'
      || normalizedTargetRole === 'coach'
  }

  return false
}

export function canManageSubscriptions(role: Role | null | undefined) {
  return hasAnyRole(role, ADMIN_ROLES)
}

export function canCreateSubscription(role: Role | null | undefined) {
  return canAccessMembersList(role)
}

export function canManageMemberAccountAccess(role: Role | null | undefined) {
  return canAccessMembersList(role)
}

export function canResendInvite(role: Role | null | undefined) {
  return canManageMemberAccountAccess(role)
}

export function canManageRoles(role: Role | null | undefined) {
  return hasAnyRole(role, SUPER_ADMIN_ROLES)
}

export function canDeleteUser(role: Role | null | undefined, args?: { isSelf?: boolean }) {
  return hasAnyRole(role, SUPER_ADMIN_ROLES) && !args?.isSelf
}

export function canAccessScan(role: Role | null | undefined) {
  return hasAnyRole(role, FRONT_DESK_ROLES) || hasAnyRole(role, SCAN_TERMINAL_ROLES)
}

export function canAccessKiosk(role: Role | null | undefined) {
  return hasAnyRole(role, FRONT_DESK_ROLES)
}

export function isScanTerminalRole(role: Role | null | undefined) {
  return hasAnyRole(role, SCAN_TERMINAL_ROLES)
}

export function canAccessScanTerminalOnly(role: Role | null | undefined) {
  return canAccessScan(role) && !canAccessKiosk(role)
}

export function isScanTerminalPathAllowed(pathname: string | null | undefined) {
  const path = String(pathname || '').trim() || '/'
  return path === '/scan' || path === '/scan/result' || path === '/login' || path === '/logout'
}

export function canAccessScanAudit(role: Role | null | undefined) {
  return hasAnyRole(role, ADMIN_ROLES)
}

export function canAccessHealthMonitor(role: Role | null | undefined) {
  return hasAnyRole(role, ADMIN_ROLES)
}

export function canAccessPermissionsAudit(role: Role | null | undefined) {
  return hasAnyRole(role, SUPER_ADMIN_ROLES)
}

export function canAccessPayments(role: Role | null | undefined) {
  return hasAnyRole(role, FINANCE_READ_ROLES)
}

export function canManagePayments(role: Role | null | undefined) {
  return hasAnyRole(role, FINANCE_ROLES)
}

export function canAccessCashReport(role: Role | null | undefined) {
  return hasAnyRole(role, FINANCE_ROLES)
}

export function canAccessBanking(role: Role | null | undefined) {
  return hasAnyRole(role, SUPER_ADMIN_ROLES)
}

export function canAccessExpenses(role: Role | null | undefined) {
  return hasAnyRole(role, FINANCE_READ_ROLES)
}

export function canManageExpenses(role: Role | null | undefined) {
  return hasAnyRole(role, FINANCE_ROLES)
}

export function canAccessPersonalFunds(role: Role | null | undefined) {
  return hasAnyRole(role, FINANCE_READ_ROLES)
}

export function canManagePersonalFunds(role: Role | null | undefined) {
  return hasAnyRole(role, FINANCE_ROLES)
}

export function canAccessExternalIncome(role: Role | null | undefined) {
  return hasAnyRole(role, FINANCE_READ_ROLES)
}

export function canManageExternalIncome(role: Role | null | undefined) {
  return hasAnyRole(role, FINANCE_ROLES)
}

export function canAccessOutstandingDues(role: Role | null | undefined) {
  return hasAnyRole(role, FINANCE_READ_ROLES)
}

export function canManageOutstandingDues(role: Role | null | undefined) {
  return hasAnyRole(role, FINANCE_ROLES)
}

export function canAccessMembershipRefunds(role: Role | null | undefined) {
  return hasAnyRole(role, FINANCE_READ_ROLES)
}

export function canManageMembershipRefunds(role: Role | null | undefined) {
  return hasAnyRole(role, FINANCE_ROLES)
}

export function canAccessStaffPayroll(role: Role | null | undefined) {
  return hasAnyRole(role, FINANCE_ROLES)
}

export function canAccessVisitorTrials(role: Role | null | undefined) {
  return hasAnyRole(role, FRONT_DESK_ROLES)
}

export function canAccessFamilyIntake(role: Role | null | undefined) {
  return hasAnyRole(role, FRONT_DESK_ROLES)
}

export function canAccessFamilyAccounts(role: Role | null | undefined) {
  return hasAnyRole(role, FRONT_DESK_ROLES)
}

export function canAccessFamilyOperations(role: Role | null | undefined) {
  return hasAnyRole(role, FRONT_DESK_ROLES)
}

export function canCreateStandaloneFamily(role: Role | null | undefined) {
  return hasAnyRole(role, ADMIN_ROLES)
}

export function canManageFamilyGuardianAuthority(role: Role | null | undefined) {
  return hasAnyRole(role, ADMIN_ROLES)
}

export function canManageExceptionalFamilyActions(role: Role | null | undefined) {
  return hasAnyRole(role, SUPER_ADMIN_ROLES)
}

export function canAccessCoaches(role: Role | null | undefined) {
  return hasAnyRole(role, ADMIN_ROLES)
}

export function canAccessTrainingUseful(role: Role | null | undefined) {
  return hasAnyRole(role, ['coach', 'assistant_coach', 'head_coach', 'admin', 'super_admin'])
}

export function canAccessCoachCurriculum(role: Role | null | undefined) {
  return hasAnyRole(role, ['assistant_coach', 'coach', 'head_coach', 'super_admin'])
}

export function canManageCoachCurriculum(role: Role | null | undefined) {
  return hasAnyRole(role, ['head_coach', 'super_admin'])
}

export function canAccessCoachTrainingPrograms(role: Role | null | undefined) {
  return hasAnyRole(role, ['assistant_coach', 'coach', 'head_coach', 'super_admin'])
}

export function canManageCoachTrainingPrograms(role: Role | null | undefined) {
  return hasAnyRole(role, ['head_coach', 'super_admin'])
}

export function canAccessCoachTrainingLogs(role: Role | null | undefined) {
  return hasAnyRole(role, ['assistant_coach', 'coach', 'head_coach', 'super_admin'])
}

export function canCreateCoachTrainingLogs(role: Role | null | undefined) {
  return hasAnyRole(role, ['assistant_coach', 'coach', 'head_coach', 'super_admin'])
}

export function canManageCoachTrainingLogs(role: Role | null | undefined) {
  return hasAnyRole(role, ['head_coach', 'super_admin'])
}

export function canAccessCoachStaffAttendance(role: Role | null | undefined) {
  return hasAnyRole(role, ['assistant_coach', 'coach', 'head_coach', 'super_admin'])
}

export function canManageCoachStaffAttendance(role: Role | null | undefined) {
  return hasAnyRole(role, ['head_coach', 'super_admin'])
}

export function canAccessCoachMemberIncidents(role: Role | null | undefined) {
  return hasAnyRole(role, ['assistant_coach', 'coach', 'head_coach', 'super_admin'])
}

export function canCreateCoachMemberIncidents(role: Role | null | undefined) {
  return hasAnyRole(role, ['assistant_coach', 'coach', 'head_coach', 'super_admin'])
}

export function canManageCoachMemberIncidents(role: Role | null | undefined) {
  return hasAnyRole(role, ['head_coach', 'super_admin'])
}

export function canAccessCoachOversight(role: Role | null | undefined) {
  return hasAnyRole(role, ['head_coach', 'super_admin'])
}

export function canAccessScheduleOperations(role: Role | null | undefined) {
  return hasAnyRole(role, ['assistant_coach', 'coach', 'head_coach', 'super_admin'])
}

export function canAccessScheduleClassTemplates(role: Role | null | undefined) {
  return hasAnyRole(role, ['head_coach', 'super_admin'])
}

export function canManageScheduleClassTemplates(role: Role | null | undefined) {
  return hasAnyRole(role, ['head_coach', 'super_admin'])
}

export function canAccessScheduleTrainingSessions(role: Role | null | undefined) {
  return hasAnyRole(role, ['assistant_coach', 'coach', 'head_coach', 'super_admin'])
}

export function canManageScheduleTrainingSessions(role: Role | null | undefined) {
  return hasAnyRole(role, ['head_coach', 'super_admin'])
}

export function canManageScheduleSessionCoachAssignments(role: Role | null | undefined) {
  return hasAnyRole(role, ['head_coach', 'super_admin'])
}

export function canAccessHeadCoachAthletes(role: Role | null | undefined) {
  return hasAnyRole(role, ['head_coach', 'super_admin'])
}

export function canManageCoaches(role: Role | null | undefined) {
  return hasAnyRole(role, SUPER_ADMIN_ROLES)
}

export function canAccessStore(role: Role | null | undefined) {
  return hasAnyRole(role, STORE_CUSTOMER_ROLES) || hasAnyRole(role, SUPER_ADMIN_ROLES)
}

export function canCreateStorePreorder(role: Role | null | undefined) {
  return hasAnyRole(role, STORE_CUSTOMER_ROLES)
}

export function canAccessStoreDashboard(role: Role | null | undefined) {
  return hasAnyRole(role, STORE_DASHBOARD_ROLES)
}

export function canAccessStoreCatalog(role: Role | null | undefined) {
  return hasAnyRole(role, STORE_CATALOG_ADMIN_ROLES)
}

export function canAccessStoreCatalogAdmin(role: Role | null | undefined) {
  return hasAnyRole(role, STORE_CATALOG_ADMIN_ROLES)
}

export function canManageStoreCatalog(role: Role | null | undefined) {
  return hasAnyRole(role, SUPER_ADMIN_ROLES)
}

export function canManageStoreSupplierOrders(role: Role | null | undefined) {
  return hasAnyRole(role, SUPER_ADMIN_ROLES)
}

export function canManageStorePreorders(role: Role | null | undefined) {
  return hasAnyRole(role, SUPER_ADMIN_ROLES)
}

export function canManageStoreSales(role: Role | null | undefined) {
  return hasAnyRole(role, SUPER_ADMIN_ROLES)
}

export function canAccessStoreReconciliation(role: Role | null | undefined) {
  return hasAnyRole(role, SUPER_ADMIN_ROLES)
}

export function canManageStoreReconciliation(role: Role | null | undefined) {
  return hasAnyRole(role, SUPER_ADMIN_ROLES)
}

export function canAccessStoreExpenses(role: Role | null | undefined) {
  return hasAnyRole(role, STORE_EXPENSE_ROLES)
}

export function canManageStoreExpenses(role: Role | null | undefined) {
  return hasAnyRole(role, SUPER_ADMIN_ROLES)
}

export function canAccessStoreFunding(role: Role | null | undefined) {
  return hasAnyRole(role, STORE_FUNDING_ROLES)
}

export function canManageStoreFunding(role: Role | null | undefined) {
  return hasAnyRole(role, SUPER_ADMIN_ROLES)
}

export function canAccessStoreAdmin(role: Role | null | undefined) {
  return hasAnyRole(role, SUPER_ADMIN_ROLES)
}

export function canAccessNotifications(role: Role | null | undefined) {
  return !!role && role !== 'reception' && role !== 'scan_terminal'
}

export function canManageNotifications(role: Role | null | undefined) {
  return hasAnyRole(role, NOTIFICATION_MANAGER_ROLES)
}

export function canAccessInvoices(role: Role | null | undefined) {
  return hasAnyRole(role, FINANCE_READ_ROLES)
}

export function canManageInvoices(role: Role | null | undefined) {
  return hasAnyRole(role, FINANCE_ROLES)
}

const CAPABILITY_BLUEPRINTS: CapabilityBlueprint[] = [
  {
    key: 'admin_dashboard',
    category: 'Admin ops',
    label: 'Admin dashboard',
    description: 'Open the main admin dashboard and quick actions.',
    href: '/admin',
    check: (role) => canAccessAdminDashboard(role),
  },
  {
    key: 'permissions_audit',
    category: 'Admin ops',
    label: 'Permissions audit',
    description: 'Review the internal role matrix and capability audit page.',
    href: '/admin/permissions-audit',
    check: (role) => canAccessPermissionsAudit(role),
  },
  {
    key: 'members_list',
    category: 'Front desk',
    label: 'Members list',
    description: 'Open members search and desk operations list.',
    href: '/members',
    check: (role) => canAccessMembersList(role),
  },
  {
    key: 'inactive_members',
    category: 'Front desk',
    label: 'Inactive accounts',
    description: 'Open inactive member accounts follow-up page.',
    href: '/admin/members/inactive',
    check: (role) => canAccessInactiveMembers(role),
  },
  {
    key: 'front_desk_center',
    category: 'Front desk',
    label: 'Front desk center',
    description: 'Open the reception command center with scan, renewals, dues and contact queue.',
    href: '/reception',
    check: (role) => canAccessReceptionDesk(role),
  },
  {
    key: 'crm_queue',
    category: 'Front desk',
    label: 'Follow-up CRM',
    description: 'Contact members who need WhatsApp, call or later follow-up outside the immediate Front Desk flow.',
    href: '/admin/crm',
    check: (role) => canAccessCrm(role),
  },
  {
    key: 'prospects',
    category: 'Front desk',
    label: 'Prospects',
    description: 'Review website enquiries, contact prospects and manage follow-up.',
    href: '/admin/prospects',
    check: (role) => canAccessProspects(role),
  },
  {
    key: 'visitor_trials',
    category: 'Front desk',
    label: 'Visitor trials',
    description: 'Track free trial visitors, follow-up due cases, and member conversions.',
    href: '/admin/visitors',
    check: (role) => canAccessVisitorTrials(role),
  },
  {
    key: 'family_operations',
    category: 'Front desk',
    label: 'Family operations',
    description: 'Open the central family intake, visitor conversion, search and Family Accounts workspace.',
    href: '/admin/members/family-operations',
    check: (role) => canAccessFamilyOperations(role),
  },
  {
    key: 'family_intake',
    category: 'Front desk',
    label: 'Family intake',
    description: 'Start guardian + multi-child onboarding without requiring Super Admin.',
    href: '/admin/members/family-intake',
    check: (role) => canAccessFamilyIntake(role),
  },
  {
    key: 'family_accounts',
    category: 'Front desk',
    label: 'Family accounts',
    description: 'Review families and perform role-safe guardian/member relationship updates.',
    href: '/admin/members/families',
    check: (role) => canAccessFamilyAccounts(role),
  },
  {
    key: 'other_member_profile',
    category: 'Front desk',
    label: 'Other member profile',
    description: 'Open someone else’s member detail page.',
    href: '/members/[id]',
    check: (role) => canOpenOtherMemberProfile(role),
  },
  {
    key: 'scan',
    category: 'Front desk',
    label: 'Scan',
    description: 'Run front-desk scan flow.',
    href: '/scan',
    check: (role) => canAccessScan(role),
  },
  {
    key: 'kiosk',
    category: 'Front desk',
    label: 'Create Member',
    description: 'Open the front-desk member registration flow.',
    href: '/kiosk',
    check: (role) => canAccessKiosk(role),
  },
  {
    key: 'subscriptions_manage',
    category: 'Front desk',
    label: 'Manage subscriptions',
    description: 'Create or update subscription records in admin flows.',
    href: '/members/[id]',
    check: (role) => canManageSubscriptions(role),
  },
  {
    key: 'subscriptions_create',
    category: 'Front desk',
    label: 'Create subscriptions',
    description: 'Create subscription entries from front desk flows.',
    href: '/kiosk',
    check: (role) => canCreateSubscription(role),
  },
  {
    key: 'resend_invite',
    category: 'Front desk',
    label: 'Resend invite',
    description: 'Resend onboarding / invite email to a member.',
    href: '/members/[id]',
    check: (role) => canResendInvite(role),
  },
  {
    key: 'payments',
    category: 'Finance',
    label: 'Payments',
    description: 'Open admin payments list and exports.',
    href: '/admin/payments',
    check: (role) => canAccessPayments(role),
  },
  {
    key: 'banking',
    category: 'Finance',
    label: 'Banking',
    description: 'Review ATOM bank statement imports, inflows, outflows and transaction history.',
    href: '/admin/banking',
    check: (role) => canAccessBanking(role),
  },
  {
    key: 'outstanding_dues',
    category: 'Finance',
    label: 'Outstanding dues',
    description: 'Review outstanding member balances and payment follow-up totals.',
    href: '/admin/outstanding-dues',
    check: (role) => canAccessOutstandingDues(role),
  },
  {
    key: 'membership_refunds',
    category: 'Finance',
    label: 'Membership refunds',
    description: 'Review and manage exceptional membership refund records.',
    href: '/admin/membership-refunds',
    check: (role) => canAccessMembershipRefunds(role),
  },
  {
    key: 'staff_payroll',
    category: 'Finance',
    label: 'Staff payroll',
    description: 'Access salary calculations, payments, closeout and payroll financial data.',
    href: '/admin/staff-payroll',
    check: (role) => canAccessStaffPayroll(role),
  },
  {
    key: 'cash_report',
    category: 'Finance',
    label: 'Cash report',
    description: 'Open cash report totals, filters, and exports.',
    href: '/admin/cash-report',
    check: (role) => canAccessCashReport(role),
  },
  {
    key: 'expenses',
    category: 'Finance',
    label: 'Expenses',
    description: 'Open expense list, receipts, and exports.',
    href: '/expenses',
    check: (role) => canAccessExpenses(role),
  },
  {
    key: 'personal_funds',
    category: 'Finance',
    label: 'Personal Funds',
    description: 'Track advances, reimbursements, and personal-fund proofs.',
    href: '/admin/personal-funds',
    check: (role) => canAccessPersonalFunds(role),
  },
  {
    key: 'external_income',
    category: 'Finance',
    label: 'Other Income',
    description: 'Track money entries outside subscriptions such as bar or store sales.',
    href: '/admin/external-income',
    check: (role) => canAccessExternalIncome(role),
  },
  {
    key: 'scan_audit',
    category: 'Admin ops',
    label: 'Scan Audit',
    description: 'Review scan logs and attendance scan diagnostics.',
    href: '/admin/scan-audit',
    check: (role) => canAccessScanAudit(role),
  },
  {
    key: 'health_monitor',
    category: 'Admin ops',
    label: 'Health Monitor',
    description: 'Run and review daily health checks and report history.',
    href: '/admin/health-monitor',
    check: (role) => canAccessHealthMonitor(role),
  },
  {
    key: 'coaches',
    category: 'Admin ops',
    label: 'Coaches',
    description: 'Open coaches admin area and listing.',
    href: '/coaches',
    check: (role) => canAccessCoaches(role),
  },
  {
    key: 'coaches_manage',
    category: 'Admin ops',
    label: 'Manage coaches',
    description: 'Perform coach management actions reserved for super admins.',
    href: '/coaches',
    check: (role) => canManageCoaches(role),
  },
  {
    key: 'training_useful',
    category: 'Core',
    label: 'Coach Today',
    description: 'Open the coach-facing daily hub with sessions, logs, attendance, QR and coaching actions.',
    href: '/training-useful',
    check: (role) => canAccessTrainingUseful(role),
  },
  {
    key: 'schedule_class_templates',
    category: 'Core',
    label: 'Class templates',
    description: 'Manage the structured recurring academy class timetable used as the foundation for future dated training sessions.',
    href: '/schedule/templates',
    check: (role) => canAccessScheduleClassTemplates(role),
  },
  {
    key: 'schedule_training_sessions',
    category: 'Core',
    label: 'Scheduled sessions',
    description: 'Review dated academy sessions; coaches see their assignments while Head Coach and Super Admin can generate and manage the schedule.',
    href: '/schedule/sessions',
    check: (role) => canAccessScheduleTrainingSessions(role),
  },
  {
    key: 'schedule_session_coach_assignments_manage',
    category: 'Core',
    label: 'Manage session coach assignments',
    description: 'Assign a Primary Coach and optional Assistant Coaches to real dated training sessions.',
    href: '/schedule/sessions',
    check: (role) => canManageScheduleSessionCoachAssignments(role),
  },
  {
    key: 'coach_curriculum',
    category: 'Core',
    label: 'Training curriculum',
    description: 'Read the shared technical curriculum used by the ATOM coaching team.',
    href: '/coach-operations/curriculum',
    check: (role) => canAccessCoachCurriculum(role),
  },
  {
    key: 'coach_curriculum_manage',
    category: 'Core',
    label: 'Manage training curriculum',
    description: 'Create, edit, archive and restore curriculum items.',
    href: '/coach-operations/curriculum',
    check: (role) => canManageCoachCurriculum(role),
  },
  {
    key: 'head_coach_athletes',
    category: 'Core',
    label: 'Head coach athletes',
    description: 'Open the athlete dashboard for program, belt, attendance, competition, and promotion tracking.',
    href: '/head-coach/athletes',
    check: (role) => canAccessHeadCoachAthletes(role),
  },
  {
    key: 'roles_manage',
    category: 'Admin ops',
    label: 'Manage roles',
    description: 'Change user roles through protected admin APIs.',
    href: '/members/[id]',
    check: (role) => canManageRoles(role),
  },
  {
    key: 'users_delete',
    category: 'Admin ops',
    label: 'Delete users',
    description: 'Delete users and orphan profiles through protected admin APIs.',
    href: '/members/[id]',
    check: (role) => canDeleteUser(role),
  },
  {
    key: 'notifications_read',
    category: 'Comms',
    label: 'Notifications',
    description: 'Open notifications center.',
    href: '/notifications',
    check: (role) => canAccessNotifications(role),
  },
  {
    key: 'notifications_manage',
    category: 'Comms',
    label: 'Manage notifications',
    description: 'Run admin notification actions and protected notification APIs.',
    href: '/notifications',
    check: (role) => canManageNotifications(role),
  },
  {
    key: 'invoices',
    category: 'Finance',
    label: 'Invoices',
    description: 'Open invoice-related pages and desk invoice flows.',
    href: '/invoices',
    check: (role) => canAccessInvoices(role),
  },
  {
    key: 'store',
    category: 'Store',
    label: 'Store catalog',
    description: 'Open the store catalog and customer-facing preorder entry point.',
    href: '/store',
    check: (role) => canAccessStore(role),
  },
  {
    key: 'store_preorder_create',
    category: 'Store',
    label: 'Create store preorder',
    description: 'Submit a preorder from the store catalog as an eligible customer role.',
    href: '/store',
    check: (role) => canCreateStorePreorder(role),
  },
  {
    key: 'store_dashboard',
    category: 'Store',
    label: 'Store dashboard',
    description: 'Open store business overview for admin and super admin.',
    href: '/admin/store/dashboard',
    check: (role) => canAccessStoreDashboard(role),
  },
  {
    key: 'store_catalog_workspace',
    category: 'Store',
    label: 'Store catalog workspace',
    description: 'Open the internal store catalog page. Reception and admin are read-only, super admin can manage it.',
    href: '/admin/store',
    check: (role) => canAccessStoreCatalogAdmin(role),
  },
  {
    key: 'store_catalog_manage',
    category: 'Store',
    label: 'Manage store catalog',
    description: 'Manage products, stock visibility, and catalog state in store admin.',
    href: '/admin/store?tab=catalog',
    check: (role) => canManageStoreCatalog(role),
  },
  {
    key: 'store_supplier_orders_manage',
    category: 'Store',
    label: 'Manage supplier orders',
    description: 'Create and track supplier purchase orders in store admin.',
    href: '/admin/store?tab=supplier-orders',
    check: (role) => canManageStoreSupplierOrders(role),
  },
  {
    key: 'store_preorders_manage',
    category: 'Store',
    label: 'Manage store preorders',
    description: 'Review customer preorders, deposits, and readiness workflow in store admin.',
    href: '/admin/store/preorders',
    check: (role) => canManageStorePreorders(role),
  },
  {
    key: 'store_sales_manage',
    category: 'Store',
    label: 'Manage store sales',
    description: 'Record store sales, payment methods, and outstanding debts in store admin.',
    href: '/admin/store/sales',
    check: (role) => canManageStoreSales(role),
  },
  {
    key: 'store_sales_reconciliation',
    category: 'Store',
    label: 'Store sales reconciliation',
    description: 'Compare Store sales payment records with the amount actually received and validate the reconciliation.',
    href: '/admin/store/reconciliation',
    check: (role) => canAccessStoreReconciliation(role),
  },
  {
    key: 'store_expenses',
    category: 'Store',
    label: 'Store expenses',
    description: 'Review store expenses and cash visibility. Admin is read-only; super admin can manage entries.',
    href: '/admin/store/expenses',
    check: (role) => canAccessStoreExpenses(role),
  },
  {
    key: 'store_funding',
    category: 'Store',
    label: 'Store external funding',
    description: 'Review external funding loans and repayments for Store cash visibility. Admin is read-only; super admin can manage entries.',
    href: '/admin/store/funding',
    check: (role) => canAccessStoreFunding(role),
  },
  {
    key: 'store_admin',
    category: 'Store',
    label: 'Full store admin',
    description: 'Open full store admin controls reserved for super admin.',
    href: '/admin/store',
    check: (role) => canAccessStoreAdmin(role),
  },
]

export function getPermissionAuditCapabilities(): PermissionAuditCapability[] {
  return CAPABILITY_BLUEPRINTS.map(({ check, ...rest }) => ({
    ...rest,
    allowedRoles: APP_ROLES.filter((role) => check(role)),
  }))
}

export function getCapabilityCountForRole(role: Role) {
  return getPermissionAuditCapabilities().filter((cap) => cap.allowedRoles.includes(role)).length
}

export function allowedRolesLabel(roles: readonly Role[]) {
  return roles.join(', ')
}

export function roleLabel(role: Role | null | undefined) {
  switch (role) {
    case 'champion':
      return 'Champion'
    case 'vip':
      return 'VIP'
    case 'assistant_coach':
      return 'Assistant coach'
    case 'coach':
      return 'Coach'
    case 'head_coach':
      return 'Head coach'
    case 'reception':
      return 'Reception'
    case 'scan_terminal':
      return 'Scan terminal'
    case 'admin':
      return 'Admin'
    case 'super_admin':
      return 'Super admin'
    default:
      return 'Member'
  }
}

export function getAppNavForRole(role: Role): NavMenuItem[] {
  return APP_NAV_BY_ROLE[role] ?? []
}
