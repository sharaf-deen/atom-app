export const dynamic = 'force-dynamic'
export const revalidate = 0

import Link from 'next/link'
import { redirect } from 'next/navigation'
import { getSessionUser } from '@/lib/session'
import { getSupabaseAdminClientCached } from '@/lib/requestCache'

import { reviewEntry, decideEntry } from './actions'

export default async function FinancialAdjustmentsPage({searchParams}: {searchParams?: {result?: string}}) {
  const me = await getSessionUser()
  if (!me) redirect('/login?next=/admin/staff-payroll/financial-adjustments')
  if (me.role !== 'super_admin') return <main className="p-6">Access denied.</main>
  const admin = getSupabaseAdminClientCached()
  const [candidates, register] = await Promise.all([
    admin.from('payroll_late_entry_candidates').select('source_kind,source_id,operation_date,recorded_at,amount,potentially_eligible,original_month,approval_version_no').order('recorded_at',{ascending:false}).order('source_id').limit(201),
    admin.from('payroll_closed_month_adjustments').select('id,source_kind,source_id,original_month,target_month,adjustment_amount,status,reason').order('created_at',{ascending:false}).order('id').limit(201),
  ])
  const money = (value: unknown) => Number(value).toLocaleString('en-EG',{style:'currency',currency:'EGP'})
  return <main className="mx-auto max-w-5xl space-y-5 p-4">
    <Link href="/admin/staff-payroll" className="text-sm underline">Staff Payroll</Link>
    <h1 className="text-2xl font-bold">Financial Adjustments</h1>
    <p className="text-sm">Candidates are not confirmed omissions. Approved payroll and original accounting entries remain unchanged.</p>
    {searchParams?.result && <p role="status">{({invalid:'Check required fields.',failed:'Action rejected. Verify source and target month.',reviewed:'Review saved.',approved:'Approved, not applied.',cancelled:'Cancelled.'} as Record<string,string>)[searchParams.result] ?? 'Unknown result'}</p>}
    {candidates.error || register.error ? <p role="alert" className="rounded border p-4">Financial adjustments could not be loaded. Contact the administrator.</p> : <>
      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Detected late entries</h2>
        {(candidates.data ?? []).length === 0 && <p>No candidates found.</p>}
        {(candidates.data ?? []).length > 200 && <p>Showing the latest 200 candidates. More records exist.</p>}
        {(candidates.data ?? []).slice(0,200).map(row => <article key={row.source_kind+':'+row.source_id+':'+row.original_month} className="space-y-1 rounded-xl border p-3">
          <div className="flex flex-wrap justify-between gap-2"><strong>{row.source_kind.replaceAll('_',' ')}</strong><strong>{money(row.amount)}</strong></div>
          <p>Original month: {row.original_month} · Operation: {row.operation_date}</p>
          <p>Recorded: {row.recorded_at} · Approval version: {row.approval_version_no}</p>
          <p>{row.potentially_eligible ? 'Needs reconciliation' : 'Excluded payroll category'}</p>
          <p className="break-all text-xs">Source: {row.source_id}</p>
          {row.potentially_eligible && !(register.data ?? []).some(a=>a.source_kind===row.source_kind && a.source_id===row.source_id && a.original_month===row.original_month && a.status!=='cancelled') && <details><summary>Review</summary><form action={reviewEntry} className="grid gap-2">
          <input type="hidden" name="kind" value={row.source_kind}/><input type="hidden" name="source" value={row.source_id}/><input type="hidden" name="origin" value={row.original_month}/><input type="hidden" name="amount" value={row.amount}/>
          <label>Target month <input type="month" name="target" required/></label><label>Reason <textarea name="reason" required minLength={20} maxLength={1500} className="block w-full rounded border p-2"/></label>
          <label><input type="checkbox" name="confirmed" value="yes" required/> I verified the full amount was omitted and not compensated elsewhere.</label><button className="rounded border p-2">Save pending review</button></form></details>}
        </article>)}
      </section>
      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Adjustment register</h2>
        {(register.data ?? []).length === 0 && <p>No registered adjustments.</p>}
        {(register.data ?? []).length > 200 && <p>Showing the latest 200 adjustments. More records exist.</p>}
        {(register.data ?? []).slice(0,200).map(row => <article key={row.id} className="space-y-1 rounded-xl border p-3">
          <div className="flex flex-wrap justify-between gap-2"><strong>{row.status}</strong><strong>{money(row.adjustment_amount)}</strong></div>
          <p>{row.original_month} → {row.target_month}</p><p>{row.reason}</p>
          <p className="break-all text-xs">{row.source_kind}: {row.source_id}</p>
          {row.status==='pending' && <form action={decideEntry} className="grid gap-2"><input type="hidden" name="id" value={row.id}/><input type="hidden" name="decision" value="approve"/><label><input type="checkbox" name="confirmed" value="yes" required/> Confirm reconciliation and target month.</label><button className="rounded border p-2">Approve</button></form>}
          {['pending','approved'].includes(row.status) && <details><summary>Cancel adjustment</summary><form action={decideEntry} className="grid gap-2"><input type="hidden" name="id" value={row.id}/><input type="hidden" name="decision" value="cancel"/><label>Cancellation reason<textarea name="reason" required minLength={20} maxLength={1500} className="block w-full rounded border p-2"/></label><button className="rounded border p-2">Confirm cancellation</button></form></details>}
        </article>)}
      </section>
    </>}
  </main>
}
