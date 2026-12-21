export const outcomes = {
  to_contact: 'To contact',
  contacted: 'Contacted',
  awaiting_reply: 'Awaiting reply',
  interested: 'Interested',
  no_answer: 'No answer',
  not_interested: 'Not interested',
}
export const channels = {
  note: 'Internal note / reminder',
  whatsapp: 'WhatsApp',
  call: 'Call',
  email: 'Email',
  in_person: 'In person',
}
export type Touch = {
  outcome: keyof typeof outcomes
  channel: keyof typeof channels
  note: string
  actor_id: string
  created_at: string
  assigned_to: string | null
  next_date: string | null
  next_local?: string | null
  confirmed_body?: string | null
}
export type Followup = Pick<Touch, 'assigned_to' | 'next_date' | 'next_local'> & {
  outcome: Touch['outcome'] | null
  revision: string | null
  last_event_at: string | null
  latest_note: string | null
  trial_attended_at: string | null
  follow_up_due_at: string | null
  follow_up_sent_at: string | null
  has_subscription: boolean
  status: string
}
export function nextContact(row: Followup, cairoDate: (date: Date) => string) {
  if (row.has_subscription || row.status === 'closed' || row.outcome === 'not_interested') return null
  const attendedAfterUpdate = row.trial_attended_at && row.last_event_at &&
    Date.parse(row.trial_attended_at) > Date.parse(row.last_event_at)
  if (row.revision && !attendedAfterUpdate) return row.next_date
  if (row.status === 'followed_up' || !row.follow_up_due_at) return null
  return cairoDate(new Date(row.follow_up_due_at))
}
export function visitorPhone(raw: string | null) {
  const digits = (raw || '').replace(/\D/g,'').replace(/^00/, '')
  return /^01[0125]\d{8}$/.test(digits) ? '20' + digits.slice(1) : digits
}
export const queues = {
  all: 'All visitors', overdue: 'Overdue', today: 'Due today', attended: 'Trial completed',
  interested: 'Interested', awaiting_reply: 'Awaiting reply', missed: 'Check attendance',
  mine: 'Assigned to me', unassigned: 'Unassigned', not_interested: 'Not interested',
}
export function dueTime(row: Followup, due:string|null) {
  if (!due) return null
  const newerAttendance = row.trial_attended_at && row.last_event_at &&
    Date.parse(row.trial_attended_at)>Date.parse(row.last_event_at)
  return !newerAttendance && row.next_local?.startsWith(due) ? row.next_local.slice(0,16) : due+'T12:00'
}

export function matchesQueue(row: Followup & {due: string | null; trial_date: string; free_trial_used: boolean},
  queue: string, today: string, me: string, now?:string) {
  if (queue === 'all') return true
  if (row.has_subscription || row.status === 'closed') return false
  if (row.outcome === 'not_interested') return queue === row.outcome
  const attended = row.free_trial_used || !!row.trial_attended_at || ['attended','followed_up'].includes(row.status)
  switch (queue) {
    case 'today': return row.due === today
    case 'overdue': return !!row.due && (now ? (dueTime(row,row.due) || '') < now : row.due < today)
    case 'mine': return row.assigned_to === me
    case 'unassigned': return !row.assigned_to
    case 'missed': return !attended && row.trial_date < today
    case 'attended': return attended
    default: return row.outcome === queue
  }
}
