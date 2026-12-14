'use server'
import { redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'
import { getSessionUser } from '@/lib/session'
import { getSupabaseAdminClientCached } from '@/lib/requestCache'

const page = '/admin/staff-payroll/financial-adjustments'
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const month = /^20\d{2}-(0[1-9]|1[0-2])-01$/
const field = (form: FormData, name: string) => String(form.get(name) ?? '').trim()

export async function reviewEntry(form: FormData) {
  const me = await getSessionUser()
  if (me?.role !== 'super_admin') redirect('/login')
  const kind = field(form,'kind'), source = field(form,'source'), origin = field(form,'origin')
  const target = field(form,'target')+'-01', reason = field(form,'reason'), amount = Number(field(form,'amount'))
  if (!['expense','membership_payment','membership_refund'].includes(kind) || !uuid.test(source) || !month.test(origin) || !month.test(target) || target <= origin || !Number.isFinite(amount) || amount <= 0 || reason.length < 20 || reason.length > 1500 || field(form,'confirmed') !== 'yes') redirect(page+'?result=invalid')
  const admin = getSupabaseAdminClientCached()
  const {error} = await admin.rpc('review_payroll_late_entry',{p_kind:kind,p_source:source,p_month:origin,p_target:target,p_amount:amount,p_reason:reason,p_actor:me.id})
  revalidatePath(page)
  redirect(page+'?result='+(error?'failed':'reviewed'))
}

export async function decideEntry(form: FormData) {
  const me = await getSessionUser()
  if (me?.role !== 'super_admin') redirect('/login')
  const id = field(form,'id'), decision = field(form,'decision'), reason = field(form,'reason')
  if (!uuid.test(id) || !['approve','cancel'].includes(decision) || (decision==='cancel' && (reason.length<20 || reason.length>1500)) || (decision==='approve' && field(form,'confirmed')!=='yes')) redirect(page+'?result=invalid')
  const admin = getSupabaseAdminClientCached()
  const {error} = await admin.rpc('decide_payroll_late_entry',{p_id:id,p_decision:decision,p_reason:reason,p_actor:me.id})
  revalidatePath(page)
  redirect(page+'?result='+(error?'failed':decision==='approve'?'approved':'cancelled'))
}
