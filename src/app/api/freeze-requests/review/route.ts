
export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const revalidate = 0

import { getSupabaseAdminKey } from '@/lib/supabaseAdmin'
import { NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { createSupabaseServerActionClient } from '@/lib/supabaseServer'

function json(status: number, body: any) { return NextResponse.json(body, { status }) }
function makeAdminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = getSupabaseAdminKey()
  if (!url || !key) return null
  return createClient(url, key, { auth: { persistSession: false } })
}
function addDays(dateOnly: string, days: number) {
  const [y, m, d] = dateOnly.split('-').map(Number)
  const dt = new Date(Date.UTC(y, m - 1, d))
  dt.setUTCDate(dt.getUTCDate() + days)
  return dt.toISOString().slice(0, 10)
}

export async function POST(req: Request) {
  const supabase = createSupabaseServerActionClient()
  const me = await supabase.auth.getUser()
  if (!me.data.user) return json(401, { ok: false, error: 'Not authenticated' })
  const { data: profile } = await supabase.from('profiles').select('role').eq('user_id', me.data.user.id).maybeSingle()
  if (profile?.role !== 'super_admin') return json(403, { ok: false, error: 'Only super admins can review freeze requests.' })

  const admin = makeAdminClient()
  if (!admin) return json(500, { ok: false, error: 'Missing service role key' })
  let payload: any = null
  try { payload = await req.json() } catch { payload = null }
  const id = String(payload?.id || '')
  const action = String(payload?.action || '')
  const note = String(payload?.note || '').trim()
  if (!id || !['approve', 'deny', 'already_applied'].includes(action)) return json(400, { ok: false, error: 'Invalid review action.' })
  if (action === 'deny' && !note) return json(400, { ok: false, error: 'A rejection note is required.' })

  const { data: requestRow, error: readErr } = await admin
    .from('freeze_requests')
    .select('id,member_user_id,subscription_id,requested_start_date,requested_end_date,status,requested_by_auth_user_id,request_source')
    .eq('id', id)
    .maybeSingle()
  if (readErr) return json(500, { ok: false, error: readErr.message })
  if (!requestRow) return json(404, { ok: false, error: 'Freeze request not found.' })
  if (requestRow.status !== 'pending') return json(409, { ok: false, error: 'This freeze request has already been processed.' })

  let alreadyAppliedNote: string | null = null
  if (action === 'approve') {
    if (!requestRow.subscription_id || !requestRow.requested_end_date) return json(400, { ok: false, error: 'This request is missing its subscription or end date.' })
    const expectedUntil = addDays(requestRow.requested_end_date, 1)
    const { data: applied, error: appliedErr } = await admin
      .from('subscription_freezes')
      .select('id')
      .eq('subscription_id', requestRow.subscription_id)
      .eq('freeze_from', requestRow.requested_start_date)
      .eq('freeze_until', expectedUntil)
      .is('cleared_at', null)
      .limit(1)
    if (appliedErr) return json(500, { ok: false, error: appliedErr.message })
    if ((applied ?? []).length === 0) return json(409, { ok: false, error: 'FREEZE_NOT_APPLIED' })
  }

  if (action === 'already_applied') {
    if (!requestRow.subscription_id || !requestRow.requested_end_date) return json(400, { ok: false, error: 'This request is missing its subscription or end date.' })
    if (requestRow.requested_end_date < requestRow.requested_start_date) return json(400, { ok: false, error: 'Invalid requested date range.' })
    const { data: subscription, error: subscriptionErr } = await admin.from('subscriptions')
      .select('id').eq('id', requestRow.subscription_id).eq('member_id', requestRow.member_user_id).maybeSingle()
    if (subscriptionErr) return json(500, { ok: false, error: subscriptionErr.message })
    if (!subscription) return json(409, { ok: false, error: 'The request does not match the member subscription.' })

    // freeze_until is exclusive; the requested end date is inclusive.
    const expectedUntil = addDays(requestRow.requested_end_date, 1)
    const { data: covered, error: coveredErr } = await admin.from('subscription_freezes')
      .select('id,freeze_from,freeze_until')
      .eq('subscription_id', requestRow.subscription_id)
      .lte('freeze_from', requestRow.requested_start_date)
      .gte('freeze_until', expectedUntil)
      .is('cleared_at', null)
      .limit(1)
    if (coveredErr) return json(500, { ok: false, error: coveredErr.message })
    const existing = covered?.[0]
    if (!existing) return json(409, { ok: false, error: 'No existing freeze covers the entire requested period.' })
    // Only reconcile the request. Never apply or extend a freeze here.
    alreadyAppliedNote = `Already applied: existing freeze ${existing.freeze_from} through ${addDays(existing.freeze_until, -1)} (inclusive), resume ${existing.freeze_until}. No additional token used.`
  }

  const nextStatus = action === 'deny' ? 'denied' : 'approved'
  const { data: updated, error: updateErr } = await admin
    .from('freeze_requests')
    .update({
      status: nextStatus,
      processed_by: me.data.user.id,
      processed_at: new Date().toISOString(),
      admin_note: alreadyAppliedNote || note || null,
    })
    .eq('id', id)
    .eq('status', 'pending')
    .select('id')
    .maybeSingle()
  if (updateErr) return json(500, { ok: false, error: updateErr.message })
  if (!updated) return json(409, { ok: false, error: 'This freeze request has already been processed.' })

  const notificationUserId = requestRow.requested_by_auth_user_id || requestRow.member_user_id
  const title = nextStatus === 'approved' ? 'Freeze request approved' : 'Freeze request rejected'
  const range = `${requestRow.requested_start_date} → ${requestRow.requested_end_date || '—'}`
  const body = nextStatus === 'approved'
    ? (action === 'already_applied' ? `Your freeze request for ${range} was already covered by an existing freeze. No additional token was used.` : `Your freeze request for ${range} was approved and applied.`)
    : `Your freeze request for ${range} was rejected.${note ? ` Reason: ${note}` : ''}`

  // Notification delivery is best-effort and must never undo a valid review.
  if (notificationUserId) {
    await admin.from('notifications').insert({
      user_id: notificationUserId,
      member_id: requestRow.member_user_id,
      created_by: me.data.user.id,
      kind: 'system',
      title,
      body,
    })
  }

  return json(200, { ok: true, status: nextStatus })
}
