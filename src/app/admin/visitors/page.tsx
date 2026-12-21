export const dynamic = 'force-dynamic'
export const revalidate = 0

import { visitorRegistration } from '@/lib/visitorRegistration'
import VisitorActions from './VisitorActions'
import { channels, outcomes, queues, dueTime, matchesQueue, nextContact, type Followup, type Touch } from '@/lib/visitorFollowup'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import AccessDeniedPage from '@/components/AccessDeniedPage'
import PageHeader from '@/components/layout/PageHeader'
import Section from '@/components/layout/Section'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card'
import Button from '@/components/ui/Button'
import Input from '@/components/ui/Input'
import Select from '@/components/ui/Select'
import Textarea from '@/components/ui/Textarea'
import InlineAlert from '@/components/ui/InlineAlert'
import { cairoTodayDateOnly, formatDateTimeInCairo } from '@/lib/cairoTime'
import { isISODateOnly, normalizeEmail, sanitizePhone, sanitizeSearch, sanitizeText } from '@/lib/inputGuard'
import { getSessionUserCached, getSupabaseAdminClientCached } from '@/lib/requestCache'
import { canAccessVisitorTrials, canManageVisitorFollowup } from '@/lib/rbac'

type TrialSource = 'walk_in' | 'instagram' | 'website' | 'referral' | 'whatsapp' | 'other'
type TrialStoredStatus = 'new' | 'booked' | 'attended' | 'followed_up' | 'closed'
type TrialComputedState = TrialStoredStatus | 'follow_up_due' | 'linked_member' | 'converted'
type TrialStateFilter = 'all' | TrialComputedState

type VisitorTrialRow = {
  id: string
  first_name: string
  last_name: string | null
  phone: string | null
  email: string | null
  source_key: TrialSource
  status: TrialStoredStatus
  trial_date: string
  trial_attended_at: string | null
  free_trial_used: boolean
  follow_up_due_at: string | null
  follow_up_sent_at: string | null
  notes: string | null
  linked_member_id: string | null
  family_intake_id: string | null
  family_converted_at: string | null
  updated_at: string
  guardian_phone: string | null
  guardian_email: string | null
  guardian_first_name: string | null
  linked_code: string | null
  linked_first: string | null
  linked_last: string | null
} & Followup

type LinkedProfileMini = {
  user_id: string
  member_id: string | null
  first_name: string | null
  last_name: string | null
  email: string | null
}

type EnrichedTrial = VisitorTrialRow & {
  due: string | null
  computed_state: TrialComputedState
  linked_profile: LinkedProfileMini | null
  has_subscription: boolean
}

const SOURCE_OPTIONS: Array<{ value: TrialSource; label: string }> = [
  { value: 'walk_in', label: 'Walk-in' },
  { value: 'instagram', label: 'Instagram' },
  { value: 'website', label: 'Website' },
  { value: 'referral', label: 'Referral' },
  { value: 'whatsapp', label: 'WhatsApp' },
  { value: 'other', label: 'Other' },
]

const STATE_OPTIONS: Array<{ value: TrialStateFilter; label: string }> = [
  { value: 'all', label: 'All states' },
  { value: 'booked', label: 'Booked' },
  { value: 'attended', label: 'Attended' },
  { value: 'follow_up_due', label: 'Follow-up due' },
  { value: 'followed_up', label: 'Followed up' },
  { value: 'linked_member', label: 'Member linked' },
  { value: 'converted', label: 'Converted' },
  { value: 'closed', label: 'Closed' },
]

function safeStr(value: unknown) {
  return typeof value === 'string' ? value : ''
}

function parseSourceFilter(value: unknown): TrialSource | 'all' {
  return SOURCE_OPTIONS.some((item) => item.value === value) ? (value as TrialSource) : 'all'
}

function parseStateFilter(value: unknown): TrialStateFilter {
  return STATE_OPTIONS.some((item) => item.value === value) ? (value as TrialStateFilter) : 'all'
}

function buildQueryString(params: Record<string, string | null | undefined>) {
  const sp = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) {
    const next = String(value ?? '').trim()
    if (next) sp.set(key, next)
  }
  return sp.toString()
}

function withFlash(returnQS: string, params: Record<string, string | null | undefined>) {
  const sp = new URLSearchParams(returnQS)
  for (const [key, value] of Object.entries(params)) {
    const next = String(value ?? '').trim()
    if (next) sp.set(key, next)
  }
  const qs = sp.toString()
  return `/admin/visitors${qs ? `?${qs}` : ''}`
}

function sourceLabel(source: TrialSource) {
  return SOURCE_OPTIONS.find((item) => item.value === source)?.label ?? source
}

function sourceBadgeClass(source: TrialSource) {
  switch (source) {
    case 'walk_in':
      return 'border-slate-200 bg-slate-50 text-slate-700'
    case 'instagram':
      return 'border-fuchsia-200 bg-fuchsia-50 text-fuchsia-800'
    case 'website':
      return 'border-sky-200 bg-sky-50 text-sky-800'
    case 'referral':
      return 'border-emerald-200 bg-emerald-50 text-emerald-800'
    case 'whatsapp':
      return 'border-green-200 bg-green-50 text-green-800'
    default:
      return 'border-amber-200 bg-amber-50 text-amber-900'
  }
}

function statusLabel(state: TrialComputedState) {
  switch (state) {
    case 'new':
      return 'New'
    case 'booked':
      return 'Booked'
    case 'attended':
      return 'Attended'
    case 'follow_up_due':
      return 'Follow-up due'
    case 'followed_up':
      return 'Followed up'
    case 'linked_member':
      return 'Member linked'
    case 'converted':
      return 'Converted'
    case 'closed':
      return 'Closed'
    default:
      return state
  }
}

function statusBadgeClass(state: TrialComputedState) {
  switch (state) {
    case 'booked':
      return 'border-sky-200 bg-sky-50 text-sky-800'
    case 'attended':
      return 'border-emerald-200 bg-emerald-50 text-emerald-800'
    case 'follow_up_due':
      return 'border-amber-200 bg-amber-50 text-amber-900'
    case 'followed_up':
      return 'border-indigo-200 bg-indigo-50 text-indigo-800'
    case 'linked_member':
      return 'border-violet-200 bg-violet-50 text-violet-800'
    case 'converted':
      return 'border-green-200 bg-green-50 text-green-800'
    case 'closed':
      return 'border-slate-200 bg-slate-50 text-slate-600'
    default:
      return 'border-[hsl(var(--border))] bg-[hsl(var(--bg))] text-[hsl(var(--muted))]'
  }
}

function displayName(row: Pick<VisitorTrialRow, 'first_name' | 'last_name'>) {
  return `${row.first_name ?? ''} ${row.last_name ?? ''}`.trim() || 'Unknown visitor'
}

function linkedProfileName(profile?: LinkedProfileMini | null) {
  if (!profile) return 'Linked member'
  const full = `${profile.first_name ?? ''} ${profile.last_name ?? ''}`.trim()
  return full || profile.email || profile.member_id || 'Linked member'
}

function normalizePhoneForLookup(phone?: string | null) {
  return sanitizePhone(phone ?? '').trim()
}

function buildCreateMemberHref(row: VisitorTrialRow) {
  const qs = buildQueryString({
    visitor_trial_id: row.id,
    first_name: row.first_name,
    last_name: row.last_name ?? '',
    email: row.email ?? '',
    phone: row.phone ?? '',
  })

  return `/kiosk${qs ? `?${qs}` : ''}`
}

function computeState(row: VisitorTrialRow, due: string | null, today: string): TrialComputedState {
  if (row.has_subscription) return 'converted'
  if (row.status === 'closed') return 'closed'
  if (due && due <= today) return 'follow_up_due'
  if (row.status === 'followed_up') return 'followed_up'
  if (row.linked_member_id) return 'linked_member'
  if (row.free_trial_used || row.status === 'attended' || !!row.trial_attended_at) return 'attended'
  if (row.status === 'new') return 'new'
  return 'booked'
}

async function addVisitorAction(formData: FormData) {
  'use server'

  const me = await getSessionUserCached()
  if (!me) redirect('/login?next=/admin/visitors')
  if (!canAccessVisitorTrials(me.role)) redirect('/admin/visitors?error=Access%20denied')

  const returnQS = safeStr(formData.get('return_qs'))
  const first_name = sanitizeText(formData.get('first_name'), { max: 80 })
  const last_name = sanitizeText(formData.get('last_name'), { max: 80 })
  const phone = sanitizePhone(formData.get('phone'), 32)
  const email = normalizeEmail(formData.get('email'))
  const source_key = parseSourceFilter(formData.get('source_key'))
  const trial_date = safeStr(formData.get('trial_date')).trim() || cairoTodayDateOnly()
  const notes = sanitizeText(formData.get('notes'), { max: 1000, allowNewlines: true })

  if (!first_name) redirect(withFlash(returnQS, { error: 'First name is required.' }))
  if (!phone && !email) redirect(withFlash(returnQS, { error: 'Phone or email is required.' }))
  if (email && !/^\S+@\S+\.\S+$/.test(email)) redirect(withFlash(returnQS, { error: 'Email is invalid.' }))
  if (!isISODateOnly(trial_date)) redirect(withFlash(returnQS, { error: 'Trial date is invalid.' }))
  if (source_key === 'all') redirect(withFlash(returnQS, { error: 'Source is invalid.' }))

  const admin = getSupabaseAdminClientCached()

  if (email) {
    const { data: existingEmail, error: emailError } = await admin
      .from('visitor_trials')
      .select('id')
      .ilike('email', email)
      .limit(1)

    if (emailError) redirect(withFlash(returnQS, { error: emailError.message || 'Could not validate email.' }))
    if ((existingEmail ?? []).length > 0) {
      redirect(withFlash(returnQS, { error: 'A visitor trial already exists for this email.' }))
    }
  }

  if (phone) {
    let phoneQuery = admin
      .from('visitor_trials')
      .select('id,last_name')
      .eq('first_name', first_name)
      .eq('phone', phone)
      .limit(20)

    const { data: existingPhone, error: phoneError } = await phoneQuery

    if (phoneError) redirect(withFlash(returnQS, { error: phoneError.message || 'Could not validate phone.' }))
    const duplicatePhone = (existingPhone ?? []).some((row: any) => String(row?.last_name ?? '').trim().toLowerCase() === last_name.toLowerCase())
    if (duplicatePhone) {
      redirect(withFlash(returnQS, { error: 'This visitor already used the free trial flow.' }))
    }
  }

  const registration = visitorRegistration(trial_date)
  const { error } = await admin.from('visitor_trials').insert({
    first_name,
    last_name: last_name || null,
    phone: phone || null,
    email: email || null,
    source_key,
    ...registration,
    trial_date,
    notes: notes || null,
    created_by: me.id,
    updated_by: me.id,
  })

  if (error) redirect(withFlash(returnQS, { error: error.message || 'Could not create visitor.' }))
  redirect(withFlash(returnQS, registration.status === 'attended' ? { attended: '1' } : { created: '1' }))
}

async function checkInBookingAction(formData: FormData) {
  'use server'

  const me = await getSessionUserCached()
  if (!me) redirect('/login?next=/admin/visitors')
  if (!canAccessVisitorTrials(me.role)) redirect('/admin/visitors?error=Access%20denied')

  const returnQS = safeStr(formData.get('return_qs'))
  const id = sanitizeText(formData.get('id'), { max: 80 })
  if (!id) redirect(withFlash(returnQS, { error: 'Missing visitor id.' }))

  const now = new Date()
  const today = cairoTodayDateOnly(now)
  const admin = getSupabaseAdminClientCached()
  // One-time conditional mutation: repeated or concurrent attendance cannot
  // overwrite the original attendance timestamp or restart follow-up.
  const { data: changed, error } = await admin
    .from('visitor_trials')
    .update({
      ...visitorRegistration(today, now),
      updated_by: me.id,
    })
    .eq('id', id)
    .eq('trial_date', today)
    .eq('free_trial_used', false)
    .is('trial_attended_at', null)
    .is('linked_member_id', null)
    .in('status', ['new', 'booked'])
    .select('id')
    .maybeSingle()

  if (error) redirect(withFlash(returnQS, { error: error.message || 'Could not check in this booking.' }))
  if (!changed) {
    redirect(withFlash(returnQS, {
      error: 'VISITOR_TRIAL_ALREADY_USED: this trial was already attended, converted, or is not eligible. Refresh the page.',
    }))
  }
  redirect(withFlash(returnQS, { attended: '1' }))
}

async function recordFollowup(form: FormData) {
  'use server'
  const me = await getSessionUserCached()
  if (!me || !canManageVisitorFollowup(me.role)) redirect('/admin/visitors')
  const field = (key: string) => safeStr(form.get(key)).trim()
  const qs = field('return_qs')
  const stage = field('stage')
  const reminder = field('reminder')
  const body = field('confirmed_body')
  if ((field('channel')==='whatsapp') !== !!body || body.length>4000 ||
    (reminder && !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(reminder))) {
    redirect(withFlash(qs,{error:'Check the confirmation and reminder time.'}))
  }
  if (['awaiting_reply','no_answer','interested'].includes(stage) && !reminder) {
    redirect(withFlash(qs, {error:'Choose a next follow-up date.'}))
  }
  const {error} = await getSupabaseAdminClientCached().rpc('record_visitor_followup_v2', {
    v_id: field('id'), actor: me.id, previous: field('revision') || null, seen_at: field('seen'),
    owner_id: field('owner') || null, result_code: stage, via: field('channel'),
    message: field('note'), reminder_local: reminder || null, confirmed_body: body || null,
  })
  if (error) redirect(withFlash(qs, {error: error.message === 'Visitor changed'
    ? 'Visitor changed. Review the latest activity before saving again.'
    : 'Follow-up not saved. Check the date, owner and note.'}))
  redirect(withFlash(qs, {followed_up:'1'}))
}

async function closeVisitorAction(formData: FormData) {
  'use server'

  const me = await getSessionUserCached()
  if (!me) redirect('/login?next=/admin/visitors')
  if (!canManageVisitorFollowup(me.role)) redirect('/admin/visitors?error=Access%20denied')

  const returnQS = safeStr(formData.get('return_qs'))
  const id = sanitizeText(formData.get('id'), { max: 80 })
  if (!id) redirect(withFlash(returnQS, { error: 'Missing visitor id.' }))

  const admin = getSupabaseAdminClientCached()
  // A linked Visitor must retain Member association and original trial history.
  const { data: changed, error } = await admin
    .from('visitor_trials')
    .update({
      status: 'closed',
      updated_by: me.id,
    })
    .eq('id', id)
    .is('linked_member_id', null)
    .in('status', ['new', 'booked', 'attended', 'followed_up'])
    .select('id')
    .maybeSingle()

  if (error) redirect(withFlash(returnQS, { error: error.message || 'Could not close visitor.' }))
  if (!changed) {
    redirect(withFlash(returnQS, {
      error: 'VISITOR_CLOSE_NOT_ELIGIBLE: Visitor is already closed, linked to a Member, or changed. Refresh the page.',
    }))
  }
  redirect(withFlash(returnQS, { closed: '1' }))
}

function SummaryCard({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <Card>
      <CardContent>
        <div className="text-sm text-[hsl(var(--muted))]">{label}</div>
        <div className="mt-1 text-2xl font-semibold tracking-tight">{value}</div>
        <div className="mt-1 text-xs text-[hsl(var(--muted))]">{hint}</div>
      </CardContent>
    </Card>
  )
}

function FlashBanner({
  created,
  attended,
  followedUp,
  closed,
  error,
}: {
  created: boolean
  attended: boolean
  followedUp: boolean
  closed: boolean
  error: string
}) {
  if (error) return <InlineAlert variant="error">{error}</InlineAlert>
  if (created) return <InlineAlert variant="success">Trial booking saved.</InlineAlert>
  if (attended) return <InlineAlert variant="success">Visitor checked in. Free trial recorded.</InlineAlert>
  if (followedUp) return <InlineAlert variant="success">Follow-up saved.</InlineAlert>
  if (closed) return <InlineAlert variant="success">Visitor trial closed.</InlineAlert>
  return null
}

export default async function VisitorTrialsPage({
  searchParams,
}: {
  searchParams?: Record<string, string | string[] | undefined>
}) {
  const me = await getSessionUserCached()
  if (!me) redirect('/login?next=/admin/visitors')

  if (!canAccessVisitorTrials(me.role)) {
    return (
      <AccessDeniedPage
        title="Visitors"
        subtitle="Access restricted."
        signedInAs={me.email}
        message="Only Reception / Admin / Super Admin can access visitor trials."
        allowed="reception, admin, super_admin"
        nextPath="/admin/visitors"
        actions={[{ href: '/reception', label: 'Go to Front desk' }]}
        showBackHome
      />
    )
  }

  const manage = canManageVisitorFollowup(me.role)
  const q = sanitizeSearch(typeof searchParams?.q === 'string' ? searchParams.q : '', { max: 80 })
  const source = !manage ? 'all' : parseSourceFilter(typeof searchParams?.source === 'string' ? searchParams.source : 'all')
  const state = !manage ? 'all' : parseStateFilter(typeof searchParams?.state === 'string' ? searchParams.state : 'all')
  const flashError = safeStr(searchParams?.error).trim()
  const flashCreated = safeStr(searchParams?.created).trim() === '1'
  const flashAttended = safeStr(searchParams?.attended).trim() === '1'
  const flashFollowedUp = manage && safeStr(searchParams?.followed_up).trim() === '1'
  const flashClosed = manage && safeStr(searchParams?.closed).trim() === '1'

  const selected = !manage ? 'all' : safeStr(searchParams?.queue)
  const queue = Object.prototype.hasOwnProperty.call(queues,selected) ? selected : 'all'
  const requestedPage = Math.max(1, Math.floor(Number(searchParams?.page) || 1))
  const filters = {
    queue: queue === 'all' ? undefined : queue,
    q: q || undefined,
    source: source !== 'all' ? source : undefined,
    state: state !== 'all' ? state : undefined,
  }
  const returnQS = buildQueryString({...filters,page:String(requestedPage)})
  const admin = getSupabaseAdminClientCached()
  const today = cairoTodayDateOnly()
  const nowLocal = formatDateTimeInCairo(new Date()).slice(0,16).replace(' ','T')
  const {data: templates,error:templateError} = manage ? await admin.from('prospect_message_templates')
    .select('id,channel,template_key,language,label,subject_template,body_template,is_active,updated_at')
    .eq('is_active',true) : {data:[],error:null}
  if(templateError) throw new Error('Could not load message templates')
  const {data: team,error: teamError} = manage ? await admin.from('profiles').select('user_id,first_name,last_name')
    .eq('role','super_admin').is('archived_at',null).order('first_name') : {data:[],error:null}
  if (teamError) throw new Error('Could not load super admins')
  const staff = new Map<string,string>((team || []).map(person =>
    [person.user_id, displayName(person)] as [string,string]))
  const enriched: EnrichedTrial[] = []
  // Load all matching batches before filtering dates, including old trials with a new reminder.
  for (let offset=0; ; offset+=500) {
    let query = admin.from(manage ? 'visitor_followup_queue' : 'visitor_desk_queue').select('*')
      .order('trial_date',{ascending:false}).order('id').range(offset,offset+499)
    if (source !== 'all') query = query.eq('source_key',source)
    const {data,error} = await query
    if (error) throw new Error('Could not load visitors')
    const batch = (data || []) as VisitorTrialRow[]
    for (const row of batch) {
      if (row.family_intake_id) {
        row.phone = row.guardian_phone
        row.email = row.guardian_email
      }
      if (q && ![displayName(row),row.phone,row.email,row.notes,manage ? row.latest_note : null,row.guardian_first_name,row.linked_code]
        .some(value=>value?.toLowerCase().includes(q.toLowerCase()))) continue
      const due = manage ? nextContact(row,cairoTodayDateOnly) : null
      enriched.push({...row,due,computed_state:computeState(row,due,today),
        linked_profile:row.linked_member_id ? {user_id:row.linked_member_id,member_id:row.linked_code,
          first_name:row.linked_first,last_name:row.linked_last,email:null} : null})
    }
    if (batch.length<500) break
  }
  const summary = {
    total: enriched.length,
    today: enriched.filter((row) => row.trial_date === today && row.computed_state !== 'closed' && row.computed_state !== 'converted').length,
    booked: enriched.filter((row) => row.computed_state === 'booked').length,
    attended: enriched.filter((row) => row.computed_state === 'attended').length,
    follow_up_due: enriched.filter((row) => row.computed_state === 'follow_up_due').length,
    converted: enriched.filter((row) => row.computed_state === 'converted').length,
  }

  const baseRows = enriched.filter(row=>state==='all' || row.computed_state===state)
  const filtered = baseRows.filter(row=>matchesQueue(row,queue,today,me.id,nowLocal))
  if (queue!=='all') filtered.sort((a,b)=>(dueTime(a,a.due) || '9999').localeCompare(dueTime(b,b.due) || '9999'))
  const pages = Math.max(1,Math.ceil(filtered.length/20))
  const page = Math.min(requestedPage,pages)
  const visibleRows = filtered.slice((page-1)*20,page*20)
  const pageLink = (n:number) => '/admin/visitors?' + buildQueryString({...filters,page:String(n)})
  const history = new Map<string,Touch[]>()
  const ids = visibleRows.filter(row=>row.revision).map(row=>row.id)
  if (manage && ids.length) {
    for(let offset=0; ; offset+=500) {
      const {data,error} = await admin.from('visitor_followup_events').select('*')
        .in('visitor_id',ids).order('created_at',{ascending:false}).order('id',{ascending:false}).range(offset,offset+499)
      if (error) throw new Error('Could not load visitor history')
      for (const item of data || []) {
        const list = history.get(item.visitor_id) || []
        list.push(item)
        history.set(item.visitor_id,list)
      }
      if (!data || data.length<500) break
    }
  }

  return (
    <main>
      <PageHeader
        title="Visitors"
        subtitle={manage ? 'Register trials quickly, see who is coming today, and follow up when needed.' : 'Register visitors and create members.'}
        right={
          <Button asChild href="#new-visitor">
            New visitor
          </Button>
        }
      />

      <Section className="space-y-4">
        <FlashBanner
          created={flashCreated}
          attended={flashAttended}
          followedUp={flashFollowedUp}
          closed={flashClosed}
          error={flashError}
        />

        {manage && <><div className="grid gap-4 sm:grid-cols-3">
          <SummaryCard label="Today" value={String(summary.today)} hint="Trials scheduled for today and still active." />
          <SummaryCard label="Follow-up due" value={String(summary.follow_up_due)} hint="Due today or overdue · Cairo time." />
          <SummaryCard label="Booked" value={String(summary.booked)} hint="Bookings without a recorded visit." />
        </div>

        <nav aria-label="Follow-up queues" className="flex flex-wrap gap-2">
          {Object.entries(queues).map(([key,label])=>(
            <Link key={key} href={'/admin/visitors?'+buildQueryString({...filters,queue:key})}
              aria-current={queue===key?'page':undefined}
              className={'rounded-full border px-3 py-2 text-sm font-medium '+(queue===key?'bg-black text-white':key==='overdue'?'bg-red-50 text-red-800':'bg-white')}>
              {label} · {baseRows.filter(row=>matchesQueue(row,key,today,me.id,nowLocal)).length}
            </Link>
          ))}
        </nav>
        <details className="rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--card))] p-4 shadow-soft">
          <summary className="cursor-pointer list-none">
            <div className="flex items-center justify-between gap-3">
              <div>
                <div className="font-semibold">Visitor overview</div>
                <div className="mt-1 text-sm text-[hsl(var(--muted))]">Open the broader visitor pipeline totals when needed.</div>
              </div>
              <span className="text-sm font-medium text-[hsl(var(--muted))]">Show</span>
            </div>
          </summary>
          <div className="mt-4 grid gap-3 sm:grid-cols-3">
            <SummaryCard label="All visitors" value={String(summary.total)} hint="After search and source filters." />
            <SummaryCard label="Attended" value={String(summary.attended)} hint="Attended without a subscription or due reminder." />
            <SummaryCard label="Converted" value={String(summary.converted)} hint={summary.total ? ((100 * summary.converted / summary.total).toFixed(1) + "% of matching visitors have a subscription.") : "No visitors yet."} />
          </div>
        </details></>}
      </Section>

      <Section className="grid gap-4 xl:grid-cols-[380px_minmax(0,1fr)]">
        <div id="new-visitor" className="scroll-mt-24">
          <Card>
            <CardHeader>
              <CardTitle>New visitor</CardTitle>
          </CardHeader>
          <CardContent>
            <form action={addVisitorAction} className="grid gap-3">
              <input type="hidden" name="return_qs" value={returnQS} />
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-1">
                <Input name="first_name" label="First name *" placeholder="Ahmed" required />
                <Input name="last_name" label="Last name" placeholder="Mohamed" />
              </div>
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-1">
                <Input name="phone" label="Phone" placeholder="+201…" />
                <Input name="email" label="Email" type="email" placeholder="name@example.com" />
              </div>
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-1">
                <Input name="trial_date" type="date" label="Trial date" defaultValue={today} required />
                <Select name="source_key" label="Source" defaultValue="walk_in">
                  {SOURCE_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>{option.label}</option>
                  ))}
                </Select>
              </div>
              <Textarea
                name="notes"
                label="Notes"
                rows={4}
                placeholder="Goal, age, schedule preference, who referred them, etc."
              />
              <InlineAlert variant="info" compact>
                Saving today’s trial checks the visitor in and uses their free trial. Other dates are saved as bookings.{manage && ' The first reminder is set for day 7 after check-in. Edit Next follow-up to change it.'}
              </InlineAlert>
              <div className="flex flex-wrap gap-2">
                <Button type="submit">Save visitor</Button>
                <Button asChild variant="outline" href="/kiosk">
                  Create member
                </Button>
              </div>
            </form>
            </CardContent>
          </Card>
        </div>

        <div className="space-y-4">
          <Card>
            <CardContent>
              <form method="get" action="/admin/visitors" className={manage ? 'grid gap-3 lg:grid-cols-[minmax(0,1fr)_180px_180px_auto]' : 'grid gap-3 sm:grid-cols-[1fr_auto]'}>
                <Input name="q" label="Search" defaultValue={q} placeholder="Name, phone, email or member ID" />
                {manage && <><input type="hidden" name="queue" value={queue}/>
                <Select name="source" label="Source" defaultValue={source}>
                  <option value="all">All sources</option>
                  {SOURCE_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>{option.label}</option>
                  ))}
                </Select>
                <Select name="state" label="State" defaultValue={state}>
                  {STATE_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>{option.label}</option>
                  ))}
                </Select></>}
                <div className="flex items-end gap-2">
                  <Button type="submit" variant="outline">Apply</Button>
                  <Button asChild variant="ghost" href="/admin/visitors">
                    Reset
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>

          <div className="space-y-3">
            {visibleRows.length === 0 ? (
              <Card>
                <CardContent>
                  <div className="text-sm text-[hsl(var(--muted))]">No visitor trials match the current filters.</div>
                </CardContent>
              </Card>
            ) : null}

            {visibleRows.map((row) => {
              const next = dueTime(row,row.due)
              const events = history.get(row.id) || []
              const linkedHref = row.linked_member_id ? `/members/${row.linked_member_id}` : ''
              const canCheckInBooking = row.trial_date === today && ['new','booked'].includes(row.status) && !row.trial_attended_at && !row.linked_member_id && !row.free_trial_used && row.computed_state !== 'closed' && row.computed_state !== 'converted'
              const canFollowUp = manage && !row.has_subscription && row.status !== 'closed'
              const canClose = manage && !row.linked_member_id && row.computed_state !== 'closed' && row.computed_state !== 'converted'
              const phoneForLookup = normalizePhoneForLookup(row.phone)

              return (
                <Card key={row.id + (row.revision || row.updated_at)}>
                  <CardContent>
                    <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                      <div className="min-w-0 space-y-3">
                        <div className="flex flex-wrap items-center gap-2">
                          <div className="text-lg font-semibold tracking-tight">{displayName(row)}</div>
                          <span className={`inline-flex rounded-full border px-2 py-0.5 text-xs font-medium ${statusBadgeClass(row.computed_state)}`}>
                            {statusLabel(row.computed_state)}
                          </span>
                          <span className={`inline-flex rounded-full border px-2 py-0.5 text-xs font-medium ${sourceBadgeClass(row.source_key)}`}>
                            {sourceLabel(row.source_key)}
                          </span>
                        </div>

                        <div className="grid gap-2 text-sm sm:grid-cols-2 xl:grid-cols-3">
                          <div>
                            <div className="text-[11px] font-medium uppercase tracking-wide text-[hsl(var(--muted))]">{row.family_intake_id ? 'Guardian · '+(row.guardian_first_name || 'Family') : 'Contact'}</div>
                            <div className="mt-1 space-y-1 break-words">
                              <div>{row.phone || '—'}</div>
                              <div>{row.email || '—'}</div>
                            </div>
                          </div>

                          <div>
                            <div className="text-[11px] font-medium uppercase tracking-wide text-[hsl(var(--muted))]">Trial</div>
                            <div className="mt-1 space-y-1">
                              <div>Date: <span className="font-medium">{row.trial_date || '—'}</span></div>
                              <div>Checked in: <span className="font-medium">{row.trial_attended_at ? formatDateTimeInCairo(row.trial_attended_at) : '—'}</span></div>
                            </div>
                          </div>

                          {manage && <div>
                            <div className="text-[11px] font-medium uppercase tracking-wide text-[hsl(var(--muted))]">Follow-up</div>
                            <div className="mt-1 space-y-1">
                              <div>Due: <span className="font-medium">{next?.replace('T',' ') || '—'}</span></div>
                              <div>Last contact: <span className="font-medium">{row.follow_up_sent_at ? formatDateTimeInCairo(row.follow_up_sent_at) : '—'}</span></div>
                            </div>
                          </div>}
                        </div>

                        {row.notes ? (
                          <div className="rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--bg))] px-3 py-2 text-sm text-[hsl(var(--muted))] whitespace-pre-wrap break-words">
                            {row.notes}
                          </div>
                        ) : null}

                        {row.family_intake_id ? (
                          <div className="rounded-2xl border border-sky-200 bg-sky-50 px-3 py-2 text-sm text-sky-900">
                            <div className="font-medium">Family Intake linked</div>
                            <div className="mt-1">
                              {row.family_converted_at
                                ? 'Converted to a family-managed Member. Trial history preserved.'
                                : 'Guardian context is ready for direct family conversion.'}
                            </div>
                          </div>
                        ) : null}

                        {row.linked_member_id ? (
                          <div className="rounded-2xl border border-violet-200 bg-violet-50 px-3 py-2 text-sm text-violet-900">
                            <div className="font-medium">Linked member</div>
                            <div className="mt-1 break-words">
                              {linkedProfileName(row.linked_profile)}
                              {row.linked_profile?.member_id ? ` · ${row.linked_profile.member_id}` : ''}
                              {row.has_subscription ? ' · subscription found' : ' · no subscription yet'}
                            </div>
                          </div>
                        ) : null}
                      </div>

                      <div className="flex w-full shrink-0 flex-col gap-2 lg:w-[250px]">
                        {!row.linked_member_id ? (
                          row.family_intake_id ? (
                            <Button asChild href={`/admin/members/family-intake/convert/${row.id}`}>
                              Convert to family member
                            </Button>
                          ) : (
                            <Button asChild href={buildCreateMemberHref(row)}>
                              Create member
                            </Button>
                          )
                        ) : manage && linkedHref ? (
                          <Button asChild href={linkedHref}>
                            Open member
                          </Button>
                        ) : null}

                        {canCheckInBooking ? (
                          <form action={checkInBookingAction}>
                            <input type="hidden" name="return_qs" value={returnQS} />
                            <input type="hidden" name="id" value={row.id} />
                            <Button type="submit" variant="outline" className="w-full">
                              Check in booking
                            </Button>
                          </form>
                        ) : null}

                        {canClose ? (
                          <form action={closeVisitorAction}>
                            <input type="hidden" name="return_qs" value={returnQS} />
                            <input type="hidden" name="id" value={row.id} />
                            <Button type="submit" variant="ghost" className="w-full">
                              Close
                            </Button>
                          </form>
                        ) : null}

                        {manage && phoneForLookup ? (
                          <Link
                            href={`/members?q=${encodeURIComponent(phoneForLookup)}`}
                            className="text-center text-xs text-[hsl(var(--muted))] underline underline-offset-4 hover:text-black"
                          >
                            Search existing members by phone
                          </Link>
                        ) : null}
                      </div>
                    </div>
                    {manage && <div className="mt-3 border-t pt-3 text-sm">
                      <div className="flex flex-wrap gap-2 font-medium">
                        {canFollowUp && <span>{row.outcome ? outcomes[row.outcome] : row.follow_up_sent_at ? 'Contacted' : 'To contact'}</span>}
                        {row.due && <span className={next && next<nowLocal?'rounded-full border border-rose-200 bg-rose-50 px-2 text-rose-800':'text-neutral-600'}>
                          {next && next<nowLocal?'Overdue follow-up':row.due===today?'Due today':'Next'} · {next?.replace('T',' ')}</span>}
                        <span className="text-neutral-500">{row.assigned_to ? staff.get(row.assigned_to) || 'Former staff' : 'Unassigned'}</span>
                      </div>
                      {row.latest_note && <p className="mt-2 break-words">{row.latest_note}</p>}
                      {canFollowUp && <VisitorActions id={row.id} qs={returnQS} revision={row.revision} seen={row.updated_at}
                        name={row.family_intake_id ? row.guardian_first_name || 'Guardian' : displayName(row)}
                        trialDate={row.trial_date} templates={templates || []} phone={row.phone} email={row.email}
                        attended={!!row.trial_attended_at || row.free_trial_used} owner={row.assigned_to}
                        outcome={row.outcome} due={next} today={today} staff={Array.from(staff)} save={recordFollowup}/>}
                      {(canFollowUp || !!events.length) && <details id={'history-'+row.id} className="mt-3">
                        <summary className="cursor-pointer">Activity history ({events.length})</summary>
                        <p>Last contact · {row.follow_up_sent_at ? formatDateTimeInCairo(row.follow_up_sent_at) : 'None recorded'}</p>
                        {events.map((event,index)=><div key={index} className="mt-2 border-l-2 pl-3">
                          <b>{channels[event.channel]} · {outcomes[event.outcome]}</b>
                          <p>{formatDateTimeInCairo(event.created_at)} · {staff.get(event.actor_id) || 'Staff'}</p>
                          <p>{event.assigned_to ? staff.get(event.assigned_to) || 'Former staff' : 'Unassigned'} · {event.next_local?.slice(0,16).replace('T',' ') || event.next_date || 'No reminder'}</p>
                          {event.confirmed_body && <><p>Manually confirmed · delivery unverified</p>
                            <blockquote dir="auto" className="whitespace-pre-wrap break-words">{event.confirmed_body}</blockquote></>}
                          <p className="whitespace-pre-wrap break-words">{event.note}</p>
                        </div>)}
                      </details>}
                    </div>}
                  </CardContent>
                </Card>
              )
            })}
            {pages>1 && <nav className="flex items-center justify-between gap-2">
              {page>1 ? <Button asChild variant="outline" href={pageLink(page-1)}>Previous</Button> : <span/>}
              <span>{page} / {pages} · {filtered.length} visitors</span>
              {page<pages && <Button asChild variant="outline" href={pageLink(page+1)}>Next</Button>}
            </nav>}
          </div>
        </div>
      </Section>
    </main>
  )
}
