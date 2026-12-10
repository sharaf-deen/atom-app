// src/app/admin/members/inactive/page.tsx
export const dynamic = 'force-dynamic'
export const revalidate = 0

import Link from 'next/link'
import { redirect } from 'next/navigation'
import AccessDeniedCard from '@/components/AccessDeniedCard'
import Button from '@/components/ui/Button'
import InactiveFollowupActions, {
  type InactiveActivityRow,
  type InactiveStaffRow,
  type InactiveTemplateRow,
} from '@/components/admin/members/InactiveFollowupActions'
import InactiveMessageTemplateAdmin from '@/components/admin/members/InactiveMessageTemplateAdmin'
import { getSessionUser } from '@/lib/session'
import { getSupabaseAdminClientCached } from '@/lib/requestCache'
import {
  MEMBER_LIFETIME_ACCESS_ROLES,
  MEMBER_LIKE_ROLES,
  canAccessMembersList,
  hasLifetimeGymAccess,
  normalizeRole,
  type Role,
} from '@/lib/rbac'
import { cairoTodayDateOnly } from '@/lib/cairoTime'

type InactiveReason =
  | 'all'
  | 'expired'
  | 'cancelled'
  | 'no_membership'
  | 'depleted_legacy'
  | 'other_inactive'

type MemberRow = {
  user_id: string
  member_id: string | null
  email: string | null
  first_name: string | null
  last_name: string | null
  phone: string | null
  qr_code: string | null
  role: Role | null
  created_at: string | null
  date_of_birth: string | null
}

type GuardianContact = {
  first_name: string | null
  last_name: string | null
  phone: string | null
  email: string | null
}

function guardianName(guardian: GuardianContact) {
  return `${guardian.first_name ?? ''} ${guardian.last_name ?? ''}`.trim() || 'Guardian'
}

type SubscriptionRow = {
  id: string
  member_id: string | null
  plan: string | null
  subscription_type: 'time' | 'sessions' | string | null
  status: string | null
  start_date: string | null
  end_date: string | null
  frozen_from: string | null
  frozen_until: string | null
  sessions_total: number | null
  sessions_used: number | null
  amount: number | null
  amount_due: number | null
  payment_method: string | null
  created_at: string | null
}

type FollowupStatus =
  | 'all'
  | 'to_contact'
  | 'contacted'
  | 'will_renew'
  | 'not_interested'
  | 'moved_academy'
  | 'created_by_mistake'
  | 'resolved'

type ReviewState = 'all' | 'not_reviewed' | 'reviewed'

type FollowupRow = {
  member_id: string
  status: Exclude<FollowupStatus, 'all'>
  note: string | null
  reviewed_at: string | null
  reviewed_by: string | null
  next_follow_up_at: string | null
  assigned_to: string | null
  last_contacted_at: string | null
  updated_at: string | null
}

type InactiveMember = {
  member: MemberRow
  latestSub: SubscriptionRow | null
  followup: FollowupRow | null
  primaryReason: Exclude<InactiveReason, 'all'>
  reasonLabel: string
  reasonDetail: string
  suggestedAction: string
  inactiveSinceLabel: string
  inactiveDays: number | null
  profileIssues: string[]
  accountLabel: string
  familyName: string | null
}

const PAGE_SIZE_OPTIONS = [10, 20, 50] as const
const FOLLOWUP_STATUS_OPTIONS: { value: FollowupStatus; label: string }[] = [
  { value: 'all', label: 'All follow-ups' },
  { value: 'to_contact', label: 'To contact' },
  { value: 'contacted', label: 'Contacted' },
  { value: 'will_renew', label: 'Will renew' },
  { value: 'not_interested', label: 'Not interested' },
  { value: 'moved_academy', label: 'Moved academy' },
  { value: 'created_by_mistake', label: 'Created by mistake' },
  { value: 'resolved', label: 'Resolved' },
]
const REVIEW_STATE_OPTIONS: { value: ReviewState; label: string }[] = [
  { value: 'all', label: 'All review states' },
  { value: 'not_reviewed', label: 'Not reviewed' },
  { value: 'reviewed', label: 'Reviewed' },
]
const DEFAULT_PAGE_SIZE = 20
const REASON_OPTIONS: { value: InactiveReason; label: string }[] = [
  { value: 'all', label: 'All inactive' },
  { value: 'expired', label: 'Expired' },
  { value: 'cancelled', label: 'Cancelled' },
  { value: 'no_membership', label: 'No membership yet' },
  { value: 'depleted_legacy', label: 'Depleted legacy' },
  { value: 'other_inactive', label: 'Other inactive' },
]
const MEMBER_ROLE_OPTIONS: { value: '' | Role; label: string }[] = [
  { value: '', label: 'All member roles' },
  { value: 'member', label: 'Member' },
  { value: 'champion', label: 'Champion' },
  { value: 'vip', label: 'VIP' },
]

function firstParam(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value
}

function clampInt(value: unknown, fallback: number, min: number, max: number) {
  const n = Number(value)
  if (!Number.isFinite(n)) return fallback
  return Math.max(min, Math.min(max, Math.floor(n)))
}

function normalizeReason(value: unknown): InactiveReason {
  const s = typeof value === 'string' ? value : 'all'
  return REASON_OPTIONS.some((option) => option.value === s) ? (s as InactiveReason) : 'all'
}

function normalizeFollowupStatus(value: unknown): FollowupStatus {
  const s = typeof value === 'string' ? value : 'all'
  return FOLLOWUP_STATUS_OPTIONS.some((option) => option.value === s) ? (s as FollowupStatus) : 'all'
}

function normalizeReviewState(value: unknown): ReviewState {
  const s = typeof value === 'string' ? value : 'all'
  return REVIEW_STATE_OPTIONS.some((option) => option.value === s) ? (s as ReviewState) : 'all'
}

function followupStatusLabel(value?: FollowupStatus | null) {
  const status = value || 'to_contact'
  return FOLLOWUP_STATUS_OPTIONS.find((option) => option.value === status)?.label ?? 'To contact'
}

function normalizeMemberRoleFilter(value: unknown): '' | Role {
  const role = normalizeRole(value)
  return (MEMBER_LIKE_ROLES as readonly Role[]).includes(role) ? role : ''
}

function isISODateOnly(value?: string | null) {
  return !!value && /^\d{4}-\d{2}-\d{2}$/.test(value)
}

function dateValue(value?: string | null) {
  if (!value) return 0
  const parsed = Date.parse(value)
  return Number.isFinite(parsed) ? parsed : 0
}

function formatDate(value?: string | null) {
  if (!value) return '—'
  const clean = String(value).slice(0, 10)
  if (!isISODateOnly(clean)) return clean
  const [y, m, d] = clean.split('-')
  return `${d}/${m}/${y}`
}

function diffDays(fromDate: string | null | undefined, toDate: string) {
  if (!fromDate) return null
  const from = String(fromDate).slice(0, 10)
  if (!isISODateOnly(from) || !isISODateOnly(toDate)) return null
  const start = Date.UTC(Number(from.slice(0, 4)), Number(from.slice(5, 7)) - 1, Number(from.slice(8, 10)))
  const end = Date.UTC(Number(toDate.slice(0, 4)), Number(toDate.slice(5, 7)) - 1, Number(toDate.slice(8, 10)))
  const days = Math.floor((end - start) / 86_400_000)
  return Number.isFinite(days) ? Math.max(days, 0) : null
}

function isFrozenNow(sub: SubscriptionRow, today: string) {
  const st = (sub.subscription_type ?? (sub.end_date ? 'time' : 'sessions')) as 'time' | 'sessions'
  if (st !== 'time') return false
  const until = isISODateOnly(sub.frozen_until) ? sub.frozen_until : null
  if (!until) return false
  const from = isISODateOnly(sub.frozen_from) ? sub.frozen_from : null
  return from ? today >= from && today < until : today < until
}

function isSubscriptionActive(sub: SubscriptionRow, today: string) {
  const status = String(sub.status ?? '').toLowerCase()
  if (status !== 'active') return false
  if (isFrozenNow(sub, today)) return false

  const type = (sub.subscription_type ?? (sub.end_date ? 'time' : 'sessions')) as string
  if (type === 'sessions') {
    const total = Number(sub.sessions_total ?? 0)
    const used = Number(sub.sessions_used ?? 0)
    return total > 0 && used < total
  }

  return isISODateOnly(sub.end_date) && (sub.end_date as string) >= today
}


function formatEGP(value: number | null | undefined) {
  const n = Number(value ?? 0)
  if (!Number.isFinite(n)) return '—'
  return `EGP ${n.toLocaleString('en-US', { maximumFractionDigits: 2 })}`
}

function roleLabel(role: Role | null | undefined) {
  if (!role) return 'Member'
  return role
    .split('_')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ')
}

function memberName(member: MemberRow) {
  return `${member.first_name ?? ''} ${member.last_name ?? ''}`.trim() || 'Unnamed member'
}

function profileIssues(member: MemberRow, isFamilyManaged: boolean) {
  const issues: string[] = []
  if (!isFamilyManaged && !String(member.email ?? '').trim()) issues.push('Missing email')
  if (!String(member.phone ?? '').trim()) issues.push('Missing phone')
  if (!String(member.date_of_birth ?? '').trim()) issues.push('Missing date of birth')
  return issues
}

function latestSubscriptionFor(memberId: string, byMember: Map<string, SubscriptionRow[]>) {
  const rows = byMember.get(memberId) ?? []
  if (rows.length === 0) return null
  return [...rows].sort((a, b) => {
    const aValue = dateValue(a.end_date) || dateValue(a.created_at) || dateValue(a.start_date)
    const bValue = dateValue(b.end_date) || dateValue(b.created_at) || dateValue(b.start_date)
    return bValue - aValue
  })[0]
}

function buildInactiveMember(
  member: MemberRow,
  latestSub: SubscriptionRow | null,
  today: string,
  followup: FollowupRow | null,
  account: { isFamilyManaged: boolean; isGuardianMember: boolean; familyName: string | null },
): InactiveMember {
  const issues = profileIssues(member, account.isFamilyManaged)
  const endDate = latestSub?.end_date ?? null
  const createdAt = member.created_at ? String(member.created_at).slice(0, 10) : null

  let primaryReason: InactiveMember['primaryReason'] = 'other_inactive'
  let reasonLabel = 'Other inactive'
  let reasonDetail = 'No current active or frozen membership access was found.'
  let suggestedAction = 'Review the latest subscription status before follow-up.'
  let inactiveSinceLabel = 'Inactive date unknown'
  let inactiveDays: number | null = null

  if (!latestSub) {
    primaryReason = 'no_membership'
    reasonLabel = 'No membership yet'
    reasonDetail = 'No subscription history was found for this member.'
    suggestedAction = 'Add the first subscription if this member is ready to start.'
    inactiveDays = diffDays(createdAt, today)
    inactiveSinceLabel = inactiveDays === null ? 'Created date unknown' : `Created ${inactiveDays} day(s) ago`
  } else {
    const status = String(latestSub.status ?? '').toLowerCase() || 'unknown'
    const type = String(latestSub.subscription_type ?? (latestSub.end_date ? 'time' : 'sessions')).toLowerCase()
    const plan = String(latestSub.plan ?? '').toLowerCase()
    const isLegacySessions = type === 'sessions' || plan === 'sessions'
    const total = Number(latestSub.sessions_total ?? 0)
    const used = Number(latestSub.sessions_used ?? 0)
    const isDepletedLegacy = isLegacySessions && total > 0 && used >= total

    if (status === 'cancelled') {
      primaryReason = 'cancelled'
      reasonLabel = 'Cancelled'
      reasonDetail = 'The latest subscription was cancelled.'
      suggestedAction = 'Review the cancellation context before creating a new subscription.'
      inactiveDays = diffDays(latestSub.created_at ?? createdAt, today)
      inactiveSinceLabel = inactiveDays === null ? 'Cancellation date unknown' : `Latest record ${inactiveDays} day(s) ago`
    } else if (isDepletedLegacy) {
      primaryReason = 'depleted_legacy'
      reasonLabel = 'Depleted legacy'
      reasonDetail = `Legacy session package fully used (${used}/${total} sessions).`
      suggestedAction = 'Offer a current time-based membership if the member wants to continue.'
      inactiveDays = diffDays(latestSub.created_at ?? createdAt, today)
      inactiveSinceLabel = inactiveDays === null ? 'Usage date unknown' : `Latest record ${inactiveDays} day(s) ago`
    } else if (status === 'expired' || (isISODateOnly(endDate) && (endDate as string) < today)) {
      primaryReason = 'expired'
      reasonLabel = 'Expired'
      reasonDetail = endDate ? `Latest subscription ended on ${formatDate(endDate)}.` : 'The latest subscription is marked expired.'
      suggestedAction = 'Send a renewal reminder or create a new subscription.'
      inactiveDays = diffDays(endDate ?? latestSub.created_at ?? createdAt, today)
      inactiveSinceLabel = inactiveDays === null ? 'Expiry date unknown' : `Inactive for ${inactiveDays} day(s)`
    } else {
      primaryReason = 'other_inactive'
      reasonLabel = 'Other inactive'
      reasonDetail = `Latest subscription status is ${status}.`
      suggestedAction = 'Review the member profile and latest subscription before follow-up.'
      inactiveDays = diffDays(endDate ?? latestSub.created_at ?? createdAt, today)
      inactiveSinceLabel = inactiveDays === null ? 'Inactive date unknown' : `Latest record ${inactiveDays} day(s) ago`
    }
  }

  const accountLabel = account.isGuardianMember
    ? 'Guardian + Member'
    : account.isFamilyManaged
      ? 'Family managed'
      : String(member.email ?? '').trim()
        ? 'Personal account'
        : 'Orphan profile'

  return {
    member,
    latestSub,
    followup,
    primaryReason,
    reasonLabel,
    reasonDetail,
    suggestedAction,
    inactiveSinceLabel,
    inactiveDays,
    profileIssues: issues,
    accountLabel,
    familyName: account.familyName,
  }
}

function buildPageHref(args: {
  page: number
  q: string
  reason: InactiveReason
  role: '' | Role
  inactiveSince: number
  followupStatus: FollowupStatus
  reviewState: ReviewState
  pageSize: number
}) {
  const sp = new URLSearchParams()
  if (args.q) sp.set('q', args.q)
  if (args.reason !== 'all') sp.set('reason', args.reason)
  if (args.role) sp.set('role', args.role)
  if (args.inactiveSince > 0) sp.set('inactiveSince', String(args.inactiveSince))
  if (args.followupStatus !== 'all') sp.set('followupStatus', args.followupStatus)
  if (args.reviewState !== 'all') sp.set('reviewState', args.reviewState)
  if (args.pageSize !== DEFAULT_PAGE_SIZE) sp.set('pageSize', String(args.pageSize))
  if (args.page > 1) sp.set('page', String(args.page))
  const qs = sp.toString()
  return qs ? `/admin/members/inactive?${qs}` : '/admin/members/inactive'
}

export default async function AdminInactiveMembersPage({
  searchParams,
}: {
  searchParams?: { [key: string]: string | string[] | undefined }
}) {
  const q = String(firstParam(searchParams?.q) ?? '').trim()
  const reason = normalizeReason(firstParam(searchParams?.reason))
  const role = normalizeMemberRoleFilter(firstParam(searchParams?.role))
  const inactiveSince = clampInt(firstParam(searchParams?.inactiveSince), 0, 0, 3650)
  const followupStatus = normalizeFollowupStatus(firstParam(searchParams?.followupStatus))
  const reviewState = normalizeReviewState(firstParam(searchParams?.reviewState))
  const pageSizeRaw = clampInt(firstParam(searchParams?.pageSize), DEFAULT_PAGE_SIZE, 5, 50)
  const pageSize = (PAGE_SIZE_OPTIONS as readonly number[]).includes(pageSizeRaw) ? pageSizeRaw : DEFAULT_PAGE_SIZE
  const page = clampInt(firstParam(searchParams?.page), 1, 1, 1_000_000)

  const currentPath = buildPageHref({ page, q, reason, role, inactiveSince, followupStatus, reviewState, pageSize })
  const me = await getSessionUser()
  if (!me) redirect(`/login?next=${encodeURIComponent(currentPath)}`)

  if (!canAccessMembersList(me.role)) {
    return (
      <main className="p-6">
        <h1 className="text-2xl font-bold">Inactive accounts</h1>
        <div className="mt-4 max-w-2xl">
          <AccessDeniedCard
            title="Forbidden"
            message="Only Reception / Admin / Super Admin can access inactive member accounts."
            nextPath="/admin/members/inactive"
            showBackHome
            signedInAs={me.email}
          />
        </div>
      </main>
    )
  }

  let admin: ReturnType<typeof getSupabaseAdminClientCached>
  try {
    admin = getSupabaseAdminClientCached()
  } catch {
    return (
      <main className="p-6">
        <h1 className="text-2xl font-bold">Inactive accounts</h1>
        <p className="mt-3 text-sm text-rose-700">Server env missing: NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY</p>
      </main>
    )
  }

  const today = cairoTodayDateOnly()

  const { data: profilesData, error: profilesError } = await admin
    .from('profiles')
    .select('user_id,member_id,email,first_name,last_name,phone,qr_code,role,created_at,date_of_birth')
    .in('role', [...MEMBER_LIKE_ROLES])
    .order('created_at', { ascending: false })

  const { data: subscriptionsData, error: subscriptionsError } = await admin
    .from('subscriptions')
    .select('id,member_id,plan,subscription_type,status,start_date,end_date,frozen_from,frozen_until,sessions_total,sessions_used,amount,amount_due,payment_method,created_at')
    .order('created_at', { ascending: false })

  const { data: followupsData, error: followupsError } = await admin
    .from('member_inactive_followups')
    .select('member_id,status,note,reviewed_at,reviewed_by,next_follow_up_at,assigned_to,last_contacted_at,updated_at')

  const [activitiesResult, staffResult, templatesResult] = await Promise.all([
    admin
      .from('member_inactive_activities')
      .select('id,member_id,activity_type,summary,details,actor_user_id,occurred_at')
      .order('occurred_at', { ascending: false })
      .limit(5000),
    admin
      .from('profiles')
      .select('user_id,first_name,last_name,email,role')
      .in('role', ['reception', 'admin', 'super_admin'])
      .order('first_name', { ascending: true })
      .limit(200),
    admin
      .from('inactive_message_templates')
      .select('id,channel,template_key,language,label,subject_template,body_template,is_active,updated_at')
      .eq('is_active', true)
      .order('channel', { ascending: true })
      .order('template_key', { ascending: true })
      .order('language', { ascending: true }),
  ])

  const inactiveActivities = activitiesResult.error ? [] : ((activitiesResult.data ?? []) as InactiveActivityRow[])
  const inactiveStaff = staffResult.error ? [] : ((staffResult.data ?? []) as InactiveStaffRow[])
  const inactiveTemplates = templatesResult.error ? [] : ((templatesResult.data ?? []) as InactiveTemplateRow[])

  const activitiesByMember = new Map<string, InactiveActivityRow[]>()
  for (const activity of inactiveActivities) {
    const current = activitiesByMember.get(activity.member_id) ?? []
    current.push(activity)
    activitiesByMember.set(activity.member_id, current)
  }


  const { data: familyMemberLinks, error: linksError } = await admin
    .from('family_members')
    .select('member_id,family_id')

  const { data: guardianLinks, error: guardianError } = await admin
    .from('family_guardians')
    .select('family_id,auth_user_id,first_name,last_name,phone,email')
    .order('is_primary', { ascending: false })
    .order('created_at', { ascending: true })
    .order('auth_user_id', { ascending: true })

  if (guardianError || linksError) throw guardianError || linksError

  const { data: familiesData } = await admin
    .from('families')
    .select('id,name')

  const profiles = ((profilesData ?? []) as MemberRow[]).filter((member) => !hasLifetimeGymAccess(member.role))
  const subscriptions = (subscriptionsData ?? []) as SubscriptionRow[]
  const followups = followupsError ? [] : ((followupsData ?? []) as FollowupRow[])
  const followupByMember = new Map<string, FollowupRow>()
  for (const followup of followups) {
    if (!followup?.member_id) continue
    followupByMember.set(followup.member_id, followup)
  }

  const subsByMember = new Map<string, SubscriptionRow[]>()
  for (const sub of subscriptions) {
    if (!sub.member_id) continue
    const existing = subsByMember.get(sub.member_id) ?? []
    existing.push(sub)
    subsByMember.set(sub.member_id, existing)
  }

  const familyIdByMember = new Map<string, string>()
  for (const link of familyMemberLinks ?? []) {
    const memberId = String((link as any)?.member_id ?? '')
    const familyId = String((link as any)?.family_id ?? '')
    if (memberId && familyId) familyIdByMember.set(memberId, familyId)
  }

  const familyNameById = new Map<string, string>()
  for (const family of familiesData ?? []) {
    const familyId = String((family as any)?.id ?? '')
    if (familyId) familyNameById.set(familyId, String((family as any)?.name ?? '').trim() || 'Family')
  }

  const guardiansByFamily = new Map<string, GuardianContact[]>()
  const guardianMemberIds = new Set<string>()
  for (const guardian of guardianLinks ?? []) {
    const familyId = String((guardian as any)?.family_id ?? '')
    const authUserId = String((guardian as any)?.auth_user_id ?? '')
    if (familyId) {
      const guardians = guardiansByFamily.get(familyId) ?? []
      guardians.push(guardian)
      guardiansByFamily.set(familyId, guardians)
    }
    if (authUserId) guardianMemberIds.add(authUserId)
  }

  const activeIds = new Set<string>()
  const frozenIds = new Set<string>()
  for (const member of profiles) {
    if ((MEMBER_LIFETIME_ACCESS_ROLES as readonly Role[]).includes(member.role as Role)) {
      activeIds.add(member.user_id)
    }
  }
  for (const sub of subscriptions) {
    if (!sub.member_id) continue
    if (isFrozenNow(sub, today)) frozenIds.add(sub.member_id)
    if (isSubscriptionActive(sub, today)) activeIds.add(sub.member_id)
  }

  const inactiveAll = profiles
    .filter((member) => !activeIds.has(member.user_id) && !frozenIds.has(member.user_id))
    .filter((member) => {
      const isGuardianOnly =
        guardianMemberIds.has(member.user_id) &&
        !member.qr_code?.trim() &&
        !subsByMember.has(member.user_id)
      return !isGuardianOnly
    })
    .map((member) => {
      const familyId = familyIdByMember.get(member.user_id) ?? null
      const isFamilyManaged = !String(member.email ?? '').trim() && !!familyId && guardiansByFamily.has(familyId)
      return buildInactiveMember(
        member,
        latestSubscriptionFor(member.user_id, subsByMember),
        today,
        followupByMember.get(member.user_id) ?? null,
        {
          isFamilyManaged,
          isGuardianMember: guardianMemberIds.has(member.user_id),
          familyName: familyId ? familyNameById.get(familyId) ?? null : null,
        },
      )
    })

  const counts = inactiveAll.reduce(
    (acc, item) => {
      acc.total += 1
      acc[item.primaryReason] = (acc[item.primaryReason] ?? 0) + 1
      return acc
    },
    {
      total: 0,
      expired: 0,
      cancelled: 0,
      no_membership: 0,
      depleted_legacy: 0,
      other_inactive: 0,
    } as Record<Exclude<InactiveReason, 'all'> | 'total', number>,
  )

  const needle = q.toLowerCase()
  const filtered = inactiveAll.filter((item) => {
    if (reason !== 'all' && item.primaryReason !== reason) return false
    if (role && item.member.role !== role) return false
    if (followupStatus !== 'all' && (item.followup?.status ?? 'to_contact') !== followupStatus) return false
    if (reviewState === 'reviewed' && !item.followup?.reviewed_at) return false
    if (reviewState === 'not_reviewed' && item.followup?.reviewed_at) return false
    if (inactiveSince > 0 && (item.inactiveDays === null || item.inactiveDays < inactiveSince)) return false
    if (!needle) return true

    const haystack = [
      memberName(item.member),
      item.member.member_id,
      item.member.email,
      item.member.phone,
      item.reasonLabel,
      item.reasonDetail,
      item.accountLabel,
      item.familyName,
    ]
      .filter(Boolean)
      .join(' ')
      .toLowerCase()
    return haystack.includes(needle)
  })

  const total = filtered.length
  const totalPages = Math.max(1, Math.ceil(total / pageSize))
  const safePage = Math.min(page, totalPages)
  const from = (safePage - 1) * pageSize
  const rows = filtered.slice(from, from + pageSize)

  const followupCounts = inactiveAll.reduce(
    (acc, item) => {
      const status = item.followup?.status ?? 'to_contact'
      acc[status] = (acc[status] ?? 0) + 1
      if (item.followup?.reviewed_at) acc.reviewed += 1
      return acc
    },
    { reviewed: 0 } as Record<string, number>,
  )

  const reviewedCount = followupCounts.reviewed ?? 0
  const notReviewedCount = Math.max(0, inactiveAll.length - reviewedCount)
  const followupDueCount = inactiveAll.filter((item) => {
    const value = item.followup?.next_follow_up_at
    if (!value || item.followup?.status === 'resolved') return false
    return String(value).slice(0, 10) <= today
  }).length

  const baseArgs = { q, reason, role, inactiveSince, followupStatus, reviewState, pageSize }
  const hasFilters = Boolean(q || reason !== 'all' || role || inactiveSince > 0 || followupStatus !== 'all' || reviewState !== 'all' || pageSize !== DEFAULT_PAGE_SIZE)

  return (
    <main className="mx-auto max-w-6xl space-y-4 p-4 sm:p-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold">Inactive accounts</h1>
          <p className="mt-1 max-w-3xl text-sm text-[hsl(var(--muted))]">
            Read-only view of members without active or currently frozen access. Inactive reason is based on membership lifecycle; email/Auth state is shown separately.
          </p>
        </div>
        <div className="grid w-full gap-2 sm:w-auto sm:grid-cols-2">
          <Button asChild variant="outline" href="/admin/members" className="w-full">
            ← Members
          </Button>
          <Button asChild variant="outline" href="/admin" className="w-full">
            Admin
          </Button>
        </div>
      </div>

      {(profilesError || subscriptionsError || followupsError) ? (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
          {profilesError ? <p>Profiles error: {profilesError.message}</p> : null}
          {subscriptionsError ? <p>Subscriptions error: {subscriptionsError.message}</p> : null}
          {followupsError ? <p>Follow-up error: {followupsError.message}. Required follow-up database changes may not be deployed yet.</p> : null}
        </div>
      ) : null}

      {me.role === 'super_admin' ? (
        <InactiveMessageTemplateAdmin templates={inactiveTemplates} />
      ) : null}

      <section className="space-y-3">
        <div>
          <h2 className="text-base font-semibold">Inactive follow-up queue</h2>
          <p className="text-sm text-[hsl(var(--muted))]">Choose a queue to focus on the inactive members who need attention.</p>
        </div>

        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 xl:grid-cols-7">
          <Link href="/admin/members/inactive?followupStatus=to_contact" className={`rounded-2xl border p-3 transition ${followupStatus === 'to_contact' ? 'border-black bg-black text-white' : 'border-[hsl(var(--border))] bg-white'}`}>
            <p className="text-xs font-semibold uppercase tracking-wide">To contact</p>
            <p className="mt-1 text-2xl font-bold">{followupCounts.to_contact ?? 0}</p>
          </Link>
          <Link href="/admin/members/inactive?reviewState=not_reviewed" className={`rounded-2xl border p-3 transition ${reviewState === 'not_reviewed' ? 'border-black bg-black text-white' : 'border-[hsl(var(--border))] bg-white'}`}>
            <p className="text-xs font-semibold uppercase tracking-wide">Not reviewed</p>
            <p className="mt-1 text-2xl font-bold">{notReviewedCount}</p>
          </Link>
          <div className="rounded-2xl border border-amber-200 bg-amber-50 p-3">
            <p className="text-xs font-semibold uppercase tracking-wide text-amber-800">Follow-up due</p>
            <p className="mt-1 text-2xl font-bold text-amber-900">{followupDueCount}</p>
            <p className="mt-1 text-[11px] text-amber-800">Today or overdue</p>
          </div>
          <Link href="/admin/members/inactive?reason=expired" className={`rounded-2xl border p-3 transition ${reason === 'expired' ? 'border-black bg-black text-white' : 'border-[hsl(var(--border))] bg-white'}`}>
            <p className="text-xs font-semibold uppercase tracking-wide">Expired</p>
            <p className="mt-1 text-2xl font-bold">{counts.expired}</p>
          </Link>
          <Link href="/admin/members/inactive?reason=no_membership" className={`rounded-2xl border p-3 transition ${reason === 'no_membership' ? 'border-black bg-black text-white' : 'border-[hsl(var(--border))] bg-white'}`}>
            <p className="text-xs font-semibold uppercase tracking-wide">No membership</p>
            <p className="mt-1 text-2xl font-bold">{counts.no_membership}</p>
          </Link>
          <Link href="/admin/members/inactive?reviewState=reviewed" className={`rounded-2xl border p-3 transition ${reviewState === 'reviewed' ? 'border-black bg-black text-white' : 'border-[hsl(var(--border))] bg-white'}`}>
            <p className="text-xs font-semibold uppercase tracking-wide">Reviewed</p>
            <p className="mt-1 text-2xl font-bold">{reviewedCount}</p>
          </Link>
          <Link href="/admin/members/inactive" className={`rounded-2xl border p-3 transition ${!hasFilters ? 'border-black bg-black text-white' : 'border-[hsl(var(--border))] bg-white'}`}>
            <p className="text-xs font-semibold uppercase tracking-wide">All inactive</p>
            <p className="mt-1 text-2xl font-bold">{counts.total}</p>
          </Link>
        </div>
      </section>

      <div className="rounded-2xl border border-[hsl(var(--border))] bg-white p-4 shadow-soft">
        <form action="/admin/members/inactive" className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
          <label className="block">
            <span className="text-sm font-semibold">Search</span>
            <input
              name="q"
              defaultValue={q}
              type="search"
              placeholder="Name, email, phone, ATOM ID"
              className="mt-1 w-full rounded-xl border border-[hsl(var(--border))] bg-white px-3 py-2.5 text-sm outline-none focus:border-black"
            />
          </label>
          <div className="flex gap-2">
            <Button type="submit" variant="outline">Search</Button>
            {hasFilters ? <Button asChild variant="ghost" href="/admin/members/inactive">Clear</Button> : null}
          </div>
        </form>

        <details className="mt-3 border-t border-[hsl(var(--border))] pt-3">
          <summary className="cursor-pointer text-sm font-semibold">More filters</summary>
          <form action="/admin/members/inactive" className="mt-3 grid gap-3 md:grid-cols-2 xl:grid-cols-4">
            <input type="hidden" name="q" value={q} />
            <label className="block">
              <span className="text-sm font-semibold">Reason</span>
              <select name="reason" defaultValue={reason} className="mt-1 w-full rounded-xl border px-3 py-2 text-sm">
                {REASON_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
              </select>
            </label>
            <label className="block">
              <span className="text-sm font-semibold">Role</span>
              <select name="role" defaultValue={role} className="mt-1 w-full rounded-xl border px-3 py-2 text-sm">
                {MEMBER_ROLE_OPTIONS.map((option) => <option key={option.value || 'all'} value={option.value}>{option.label}</option>)}
              </select>
            </label>
            <label className="block">
              <span className="text-sm font-semibold">Inactive since</span>
              <select name="inactiveSince" defaultValue={String(inactiveSince)} className="mt-1 w-full rounded-xl border px-3 py-2 text-sm">
                <option value="0">Any duration</option>
                <option value="7">7+ days</option>
                <option value="14">14+ days</option>
                <option value="30">30+ days</option>
                <option value="60">60+ days</option>
                <option value="90">90+ days</option>
              </select>
            </label>
            <label className="block">
              <span className="text-sm font-semibold">Follow-up</span>
              <select name="followupStatus" defaultValue={followupStatus} className="mt-1 w-full rounded-xl border px-3 py-2 text-sm">
                {FOLLOWUP_STATUS_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
              </select>
            </label>
            <label className="block">
              <span className="text-sm font-semibold">Reviewed</span>
              <select name="reviewState" defaultValue={reviewState} className="mt-1 w-full rounded-xl border px-3 py-2 text-sm">
                {REVIEW_STATE_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
              </select>
            </label>
            <label className="block">
              <span className="text-sm font-semibold">Rows</span>
              <select name="pageSize" defaultValue={String(pageSize)} className="mt-1 w-full rounded-xl border px-3 py-2 text-sm">
                {PAGE_SIZE_OPTIONS.map((option) => <option key={option} value={option}>{option}</option>)}
              </select>
            </label>
            <div className="flex items-end gap-2">
              <Button type="submit">Apply</Button>
              <Button asChild variant="outline" href="/admin/members/inactive">Reset</Button>
            </div>
          </form>
        </details>
      </div>

      <div className="flex flex-col gap-2 text-sm text-[hsl(var(--muted))] sm:flex-row sm:items-center sm:justify-between">
        <p>
          Showing <span className="font-semibold text-[hsl(var(--fg))]">{rows.length}</span> of{' '}
          <span className="font-semibold text-[hsl(var(--fg))]">{total}</span> filtered inactive account(s)
        </p>
        <p>Today: {formatDate(today)}</p>
      </div>

      <section className="space-y-3">
        {rows.map((item) => {
          const member = item.member
            const familyId = familyIdByMember.get(member.user_id)
            const guardians = familyId ? guardiansByFamily.get(familyId) ?? [] : []
            const dob = member.date_of_birth
            const adulthoodDate = isISODateOnly(dob) && dob
              ? `${Number(dob.slice(0, 4)) + 18}${dob.slice(4)}`
              : null
            const useGuardianContact = guardians.length > 0 && (adulthoodDate
              ? today < adulthoodDate
              : !!familyId && !guardianMemberIds.has(member.user_id))
            const phoneGuardian = useGuardianContact
              ? guardians.find((guardian) => guardian.phone?.trim())
              : undefined
            const emailGuardian = useGuardianContact
              ? guardians.find((guardian) => guardian.email?.trim())
              : undefined
            const contactPhone = useGuardianContact ? phoneGuardian?.phone?.trim() : member.phone
            const contactEmail = useGuardianContact ? emailGuardian?.email?.trim() : member.email
          const latest = item.latestSub
          return (
            <article key={member.user_id} className="rounded-3xl border border-[hsl(var(--border))] bg-[hsl(var(--card))] p-4 shadow-soft">
              <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-lg font-bold leading-6">{memberName(member)}</h2>
                    <span className="rounded-full border border-[hsl(var(--border))] bg-[hsl(var(--bg))] px-2 py-0.5 text-xs font-semibold">{roleLabel(member.role)}</span>
                    <span className="rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-800">{item.reasonLabel}</span>
                    <span className="rounded-full border border-sky-200 bg-sky-50 px-2 py-0.5 text-xs font-semibold text-sky-800">{item.accountLabel}</span>
                    {item.familyName ? <span className="rounded-full border border-[hsl(var(--border))] bg-[hsl(var(--bg))] px-2 py-0.5 text-xs font-semibold">{item.familyName}</span> : null}
                  </div>
                  <p className="mt-1 text-sm text-[hsl(var(--muted))] break-words">
                    ID {member.member_id || '—'} · {member.email || 'No email'} · {member.phone || 'No phone'}
                  </p>
                </div>
                <Button asChild variant="outline" className="w-full lg:w-auto" href={`/members/${member.user_id}`}>
                  Open profile
                </Button>
              </div>

              <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-4">
                <div className="rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--bg))] p-3">
                  <p className="text-xs font-semibold uppercase text-[hsl(var(--muted))]">Reason detail</p>
                  <p className="mt-1 text-sm font-medium">{item.reasonDetail}</p>
                </div>
                <div className="rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--bg))] p-3">
                  <p className="text-xs font-semibold uppercase text-[hsl(var(--muted))]">Inactive duration</p>
                  <p className="mt-1 text-sm font-medium">{item.inactiveSinceLabel}</p>
                </div>
                <div className="rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--bg))] p-3">
                  <p className="text-xs font-semibold uppercase text-[hsl(var(--muted))]">Latest subscription</p>
                  <p className="mt-1 text-sm font-medium">{latest ? `${latest.plan || 'Plan'} · ${latest.status || 'status unknown'}` : 'No subscription history'}</p>
                  {latest ? <p className="mt-1 text-xs text-[hsl(var(--muted))]">End: {formatDate(latest.end_date)} · Due: {formatEGP(latest.amount_due)}</p> : null}
                </div>
                <div className="rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--bg))] p-3">
                  <p className="text-xs font-semibold uppercase text-[hsl(var(--muted))]">Suggested action</p>
                  <p className="mt-1 text-sm font-medium">{item.suggestedAction}</p>
                </div>
              </div>

              <div className="mt-4 rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--bg))] p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-semibold uppercase text-[hsl(var(--muted))]">Follow-up</p>
                    <p className="mt-1 text-sm font-medium">{followupStatusLabel(item.followup?.status)}</p>
                    {item.followup?.reviewed_at ? (
                      <p className="mt-1 text-xs text-[hsl(var(--muted))]">Reviewed {formatDate(item.followup.reviewed_at)}</p>
                    ) : null}
                  </div>
                  {item.followup?.next_follow_up_at ? (
                    <span className="rounded-full border border-[hsl(var(--border))] bg-[hsl(var(--card))] px-3 py-1 text-xs font-semibold">
                      Next: {formatDate(item.followup.next_follow_up_at)}
                    </span>
                  ) : null}
                </div>
                {item.followup?.note ? (
                  <p className="mt-2 whitespace-pre-wrap text-sm text-[hsl(var(--muted))]">{item.followup.note}</p>
                ) : null}
                {useGuardianContact ? (
                  <div className="mt-2 break-words text-sm text-[hsl(var(--muted))]">
                    <p>Guardian phone: {phoneGuardian ? `${guardianName(phoneGuardian)} · ${contactPhone}` : 'Unavailable'}</p>
                    <p>Guardian email: {emailGuardian ? `${guardianName(emailGuardian)} · ${contactEmail}` : 'Unavailable'}</p>
                  </div>
                ) : null}
                <InactiveFollowupActions
                  memberId={member.user_id}
                  memberName={memberName(member)}
                  atomId={member.member_id}
                  email={contactEmail}
                  phone={contactPhone}
                  reasonLabel={item.reasonLabel}
                  reasonDetail={item.reasonDetail}
                  suggestedAction={item.suggestedAction}
                  latestSubscriptionLabel={latest ? `${latest.plan || 'Plan'} · ${latest.status || 'status unknown'}` : 'No subscription history'}
                  profileHref={`/members/${member.user_id}`}
                  subscriptionsHref={`/members/${member.user_id}#subscriptions`}
                  initialStatus={item.followup?.status ?? 'to_contact'}
                  initialNote={item.followup?.note ?? ''}
                  initialNextFollowUpAt={item.followup?.next_follow_up_at ?? ''}
                  initialAssignedTo={item.followup?.assigned_to ?? ''}
                  initialLastContactedAt={item.followup?.last_contacted_at ?? ''}
                  initialReviewedAt={item.followup?.reviewed_at ?? ''}
                  inactiveDays={item.inactiveDays}
                  latestSubscriptionPlan={latest?.plan ?? null}
                  latestSubscriptionEndDate={latest?.end_date ?? null}
                  latestAmountDue={Number(latest?.amount_due ?? 0)}
                  staff={inactiveStaff}
                  templates={inactiveTemplates}
                  initialActivities={activitiesByMember.get(member.user_id) ?? []}
                />
              </div>

              {item.profileIssues.length > 0 ? (
                <div className="mt-3 rounded-2xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
                  Profile issue(s): {item.profileIssues.join(' · ')}
                </div>
              ) : null}
            </article>
          )
        })}

        {rows.length === 0 ? (
          <div className="rounded-3xl border border-[hsl(var(--border))] bg-[hsl(var(--card))] p-8 text-center shadow-soft">
            <p className="font-semibold">No inactive accounts found</p>
            <p className="mt-1 text-sm text-[hsl(var(--muted))]">Try changing the filters.</p>
          </div>
        ) : null}
      </section>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="text-sm text-[hsl(var(--muted))]">
          Page <span className="font-medium text-[hsl(var(--fg))]">{safePage}</span> / {totalPages}
        </div>
        <div className="grid w-full grid-cols-2 gap-2 sm:w-auto sm:grid-cols-4">
          <Button asChild variant="outline" className={`w-full ${safePage <= 1 ? 'pointer-events-none opacity-50' : ''}`} href={buildPageHref({ ...baseArgs, page: 1 })}>First</Button>
          <Button asChild variant="outline" className={`w-full ${safePage <= 1 ? 'pointer-events-none opacity-50' : ''}`} href={buildPageHref({ ...baseArgs, page: Math.max(1, safePage - 1) })}>Prev</Button>
          <Button asChild variant="outline" className={`w-full ${safePage >= totalPages ? 'pointer-events-none opacity-50' : ''}`} href={buildPageHref({ ...baseArgs, page: Math.min(totalPages, safePage + 1) })}>Next</Button>
          <Button asChild variant="outline" className={`w-full ${safePage >= totalPages ? 'pointer-events-none opacity-50' : ''}`} href={buildPageHref({ ...baseArgs, page: totalPages })}>Last</Button>
        </div>
      </div>

      <p className="text-xs text-[hsl(var(--muted))]">
This page manages inactive-member follow-up only. It does not modify member accounts, subscriptions, access, or roles.
      </p>
    </main>
  )
}
