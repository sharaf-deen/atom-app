// ATOM Staff Payroll — Staging owner monthly coaching aggregate verification.
export const dynamic = 'force-dynamic'
export const revalidate = 0

import { redirect } from 'next/navigation'
import { getSessionUser } from '@/lib/session'
import { createSupabaseRSC } from '@/lib/supabaseServer'

type OwnerRow = {
  staff_user_id: string
  staff_name: string
  owner_sessions: number
  native_approved_sessions: number
  native_submitted_sessions: number
  status: string
  effective_sessions: number | null
}

export default async function OwnerCoachingPage({ searchParams }: {
  searchParams?: { month?: string }
}) {
  const me = await getSessionUser()
  if (!me) redirect('/login')
  if (me.role !== 'super_admin') redirect('/forbidden')
  const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(searchParams?.month ?? '')
    ? String(searchParams!.month)
    : '2026-11'
  const { data, error } = await (createSupabaseRSC() as any)
    .rpc('staff_payroll_owner_coaching_preview_v1', { p_month_start: month + '-01' })
  const rows: OwnerRow[] = error ? [] : (data ?? [])
  const total = rows.reduce((sum, row) => sum + Number(row.owner_sessions ?? 0), 0)
  return <main className="mx-auto max-w-5xl space-y-5 p-5">
    <div><a className="underline" href="/admin/staff-payroll/calculation">Back to Staff Payroll</a></div>
    <header className="rounded-2xl border bg-white p-5">
      <h1 className="text-2xl font-bold">Owner-confirmed monthly coaching totals</h1>
      <p className="mt-2 text-sm text-gray-700">Staging verification only. Monthly totals must not be added to already approved native coaching sessions. No salary approval occurs on this page.</p>
      <div className="mt-4 font-semibold">Month: {month} · Staff: {rows.length} · Declared sessions: {total}</div>
    </header>
    {error && <p role="alert" className="rounded-xl border border-red-300 bg-red-50 p-4">Monthly coaching preview unavailable. Verify Staging migration and session permissions.</p>}
    {!error && <section className="overflow-x-auto rounded-2xl border bg-white p-5">
      {rows.length === 0 ? <p>No monthly totals recorded in Staging. Production data is never copied automatically.</p>
      : <table className="w-full text-left text-sm"><thead><tr className="border-b">
        <th className="py-2">Coach</th><th>Declared</th><th>Native approved</th><th>Reconciliation</th>
      </tr></thead><tbody>{rows.map(row => <tr key={row.staff_user_id} className="border-b">
        <td className="py-2">{row.staff_name}</td><td>{row.owner_sessions}</td>
        <td>{row.native_approved_sessions}</td>
        <td>{row.status === 'native_reconciled' ? 'Matched once' : row.status === 'native_conflict_blocked' ? 'Conflict — blocked' : 'Draft only — approval blocked'}</td>
      </tr>)}</tbody></table>}
    </section>}
  </main>
}
