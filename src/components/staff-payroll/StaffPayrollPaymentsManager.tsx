'use client'

import * as React from 'react'
import { useRouter } from 'next/navigation'

type Snapshot = {
  id: string
  month_start: string
  status: string
  approval_version_no: number
  approved_at: string | null
  calculated_payroll_total: number
  staff_count: number
}

type ApprovalVersion = {
  id: string
  snapshot_id: string
  month_start: string
  version_no: number
  approved_at: string
  approved_by_name_snapshot: string
  calculated_payroll_total: number
  staff_count: number
}

type ApprovalCalculation = {
  id: string
  approval_version_id: string
  snapshot_id: string
  month_start: string
  staff_user_id: string
  staff_name_snapshot: string
  staff_role_snapshot: string | null
  fixed_monthly_base: number
  weighted_hour_rate: number
  actual_hours: number
  weighted_hours: number
  task_compensation: number
  performance_bonus: number
  dynamic_task_supplement: number
  salary_before_adjustments: number
  manual_bonus: number
  manual_deduction: number
  net_manual_adjustment: number
  calculated_salary: number
  adjustment_breakdown: Array<{
    adjustment_id: string
    adjustment_type: 'bonus' | 'deduction'
    amount: number
    reason: string
    created_at: string
    created_by_name_snapshot: string
  }>
}

type SalaryPayment = {
  id: string
  approval_version_id: string
  approval_calculation_id: string
  snapshot_id: string
  month_start: string
  approval_version_no: number
  staff_user_id: string
  staff_name_snapshot: string
  approved_salary_amount: number
  amount: number
  payment_method: string
  payment_date: string
  reference: string | null
  note: string | null
  status: string
  recorded_at: string
  recorded_by_name_snapshot: string
  reversed_at: string | null
  reversed_by_name_snapshot: string | null
  reversal_reason: string | null
}

type PaymentCloseout = {
  id: string
  approval_version_id: string
  snapshot_id: string
  month_start: string
  approval_version_no: number
  approved_payroll_total: number
  payable_salary_total: number
  active_payment_total: number
  active_payment_count: number
  staff_count: number
  status: string
  closeout_note: string | null
  closed_at: string
  closed_by_name_snapshot: string
  reopened_at: string | null
  reopened_by_name_snapshot: string | null
  reopen_reason: string | null
}

type Props = {
  monthStart: string
  snapshot: Snapshot | null
  currentVersion: ApprovalVersion | null
  versions: ApprovalVersion[]
  calculations: ApprovalCalculation[]
  payments: SalaryPayment[]
  closeouts: PaymentCloseout[]
  canWrite: boolean
}

type PaymentDraft = {
  amount: string
  paymentPurpose: 'salary_balance' | 'prior_advance'
  advanceAcknowledged: boolean
  paymentMethod: 'cash' | 'instapay' | 'bank_transfer'
  paymentDate: string
  reference: string
  note: string
}

function money(value: number) {
  const amount = Number(value ?? 0)
  try {
    return new Intl.NumberFormat('en-EG', {
      style: 'currency',
      currency: 'EGP',
      maximumFractionDigits: 2,
    }).format(amount)
  } catch {
    return `${amount.toLocaleString('en-US', { maximumFractionDigits: 2 })} EGP`
  }
}

function number(value: number) {
  return Number(value ?? 0).toLocaleString('en-US', {
    maximumFractionDigits: 2,
  })
}

function monthLabel(monthStart: string) {
  const [year, month] = monthStart.slice(0, 7).split('-').map(Number)
  const date = new Date(Date.UTC(year, month - 1, 1))
  return new Intl.DateTimeFormat('en-US', {
    timeZone: 'UTC',
    month: 'long',
    year: 'numeric',
  }).format(date)
}

function dateTimeLabel(value: string | null) {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Africa/Cairo',
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date)
}

function roleLabel(role: string | null) {
  switch (role) {
    case 'super_admin':
      return 'Super Admin'
    case 'admin':
      return 'Admin'
    case 'reception':
      return 'Reception'
    case 'head_coach':
      return 'Head Coach'
    case 'assistant_coach':
      return 'Assistant Coach'
    case 'coach':
      return 'Coach'
    default:
      return role || 'Staff'
  }
}

function methodLabel(method: string) {
  switch (method) {
    case 'cash':
      return 'Cash'
    case 'instapay':
      return 'Instapay'
    case 'bank_transfer':
      return 'Bank Transfer'
    default:
      return method
  }
}

function cairoToday() {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Cairo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date())

  const year = parts.find((part) => part.type === 'year')?.value
  const month = parts.find((part) => part.type === 'month')?.value
  const day = parts.find((part) => part.type === 'day')?.value
  return year && month && day ? `${year}-${month}-${day}` : new Date().toISOString().slice(0, 10)
}

function statusFor(due: number, paid: number) {
  const remaining = Math.max(0, due - paid)
  if (due <= 0 || remaining <= 0.005) return 'paid'
  if (paid > 0) return 'partially_paid'
  return 'unpaid'
}

function statusLabel(status: string, due: number) {
  if (due <= 0) return 'No payment due'
  if (status === 'paid') return 'Paid'
  if (status === 'partially_paid') return 'Partially Paid'
  return 'Unpaid'
}

function statusClass(status: string, due: number) {
  if (due <= 0 || status === 'paid') {
    return 'border-emerald-200 bg-emerald-50 text-emerald-800'
  }
  if (status === 'partially_paid') {
    return 'border-amber-200 bg-amber-50 text-amber-900'
  }
  return 'border-slate-200 bg-slate-50 text-slate-700'
}

export default function StaffPayrollPaymentsManager({
  monthStart,
  snapshot,
  currentVersion,
  versions,
  calculations,
  payments,
  closeouts,
  canWrite,
}: Props) {
  const router = useRouter()
  const today = React.useMemo(() => cairoToday(), [])

  const currentPayments = React.useMemo(
    () =>
      currentVersion
        ? payments.filter((payment) => payment.approval_version_id === currentVersion.id)
        : [],
    [payments, currentVersion]
  )

  const activeCurrentPayments = React.useMemo(
    () => currentPayments.filter((payment) => payment.status === 'active'),
    [currentPayments]
  )

  const currentCloseout = React.useMemo(
    () =>
      currentVersion
        ? closeouts.find(
            (closeout) =>
              closeout.approval_version_id === currentVersion.id &&
              closeout.status === 'closed'
          ) ?? null
        : null,
    [closeouts, currentVersion]
  )

  const paidByCalculation = React.useMemo(() => {
    const map = new Map<string, number>()
    for (const payment of activeCurrentPayments) {
      map.set(
        payment.approval_calculation_id,
        (map.get(payment.approval_calculation_id) ?? 0) + Number(payment.amount ?? 0)
      )
    }
    return map
  }, [activeCurrentPayments])

  const totals = React.useMemo(() => {
    let paid = 0
    let unpaid = 0
    let partial = 0
    let paidStaff = 0

    for (const calculation of calculations) {
      const staffPaid = paidByCalculation.get(calculation.id) ?? 0
      paid += staffPaid
      const status = statusFor(calculation.calculated_salary, staffPaid)
      if (status === 'paid') paidStaff += 1
      else if (status === 'partially_paid') partial += 1
      else unpaid += 1
    }

    const approved = currentVersion?.calculated_payroll_total ?? 0
    return {
      approved,
      paid,
      remaining: Math.max(0, approved - paid),
      paidStaff,
      partial,
      unpaid,
    }
  }, [calculations, paidByCalculation, currentVersion])

  const closeoutReady = Boolean(
    currentVersion &&
      calculations.length > 0 &&
      totals.remaining <= 0.005 &&
      totals.partial === 0 &&
      totals.unpaid === 0
  )

  const [drafts, setDrafts] = React.useState<Record<string, PaymentDraft>>(() => {
    const result: Record<string, PaymentDraft> = {}
    for (const calculation of calculations) {
      const paid = paidByCalculation.get(calculation.id) ?? 0
      const remaining = Math.max(0, calculation.calculated_salary - paid)
      result[calculation.id] = {
        amount: remaining > 0 ? String(Math.round(remaining * 100) / 100) : '',
        paymentPurpose: 'salary_balance',
        advanceAcknowledged: false,
        paymentMethod: 'bank_transfer',
        paymentDate: today,
        reference: '',
        note: '',
      }
    }
    return result
  })

  const [pendingKey, setPendingKey] = React.useState<string | null>(null)
  const [message, setMessage] = React.useState<string | null>(null)
  const [error, setError] = React.useState<string | null>(null)
  const [paymentFeedback, setPaymentFeedback] = React.useState<{id: string; text: string; ok: boolean} | null>(null)
  const [reversingPaymentId, setReversingPaymentId] = React.useState<string | null>(null)
  const [reversalReason, setReversalReason] = React.useState('')
  const [closeoutNote, setCloseoutNote] = React.useState('')
  const [reopeningCloseoutId, setReopeningCloseoutId] = React.useState<string | null>(null)
  const [closeoutReopenReason, setCloseoutReopenReason] = React.useState('')

  React.useEffect(() => {
    const result: Record<string, PaymentDraft> = {}
    for (const calculation of calculations) {
      const paid = paidByCalculation.get(calculation.id) ?? 0
      const remaining = Math.max(0, calculation.calculated_salary - paid)
      result[calculation.id] = {
        amount: remaining > 0 ? String(Math.round(remaining * 100) / 100) : '',
        paymentPurpose: 'salary_balance',
        advanceAcknowledged: false,
        paymentMethod: 'bank_transfer',
        paymentDate: today,
        reference: '',
        note: '',
      }
    }
    setDrafts(result)
  }, [calculations, paidByCalculation, today])

  function updateDraft(calculationId: string, patch: Partial<PaymentDraft>) {
    setDrafts((current) => ({
      ...current,
      [calculationId]: {
        ...(current[calculationId] ?? {
          amount: '',
          paymentMethod: 'bank_transfer',
          paymentDate: today,
          reference: '',
          note: '',
        }),
        ...patch,
      },
    }))
  }

  async function post(body: any) {
    const response = await fetch('/api/staff-payroll/payments', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    const payload = await response.json().catch(() => null)
    if (!response.ok || !payload?.ok) {
      throw new Error(payload?.details || payload?.error || `HTTP_${response.status}`)
    }
    return payload
  }

  async function postCloseout(body: any) {
    const response = await fetch('/api/staff-payroll/payment-closeout', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    const payload = await response.json().catch(() => null)
    if (!response.ok || !payload?.ok) {
      throw new Error(payload?.details || payload?.error || `HTTP_${response.status}`)
    }
    return payload
  }

  async function recordPayment(calculation: ApprovalCalculation) {
    if (pendingKey) return
    setPaymentFeedback(null)
    const draft = drafts[calculation.id]
    if (!draft) return

    const amount = Number(draft.amount)
    const alreadyPaid = paidByCalculation.get(calculation.id) ?? 0
    const remaining = Math.max(0, calculation.calculated_salary - alreadyPaid)

    if (!Number.isFinite(amount) || amount <= 0) {
      setError('Enter a payment amount greater than zero.')
      setPaymentFeedback({id: calculation.id, text: 'Enter a payment amount greater than zero.', ok: false})
      return
    }
    if (amount > remaining + 0.005) {
      setError('Payment cannot exceed the remaining salary due.')
      setPaymentFeedback({id: calculation.id, text: 'Payment cannot exceed the remaining salary due.', ok: false})
      return
    }
    if (!draft.paymentDate) {
      setError('Payment date is required.')
      setPaymentFeedback({id: calculation.id, text: 'Payment date is required.', ok: false})
      return
    }
    if (draft.paymentPurpose === 'prior_advance' && calculation.manual_deduction > 0) {
      setError('This staff member already has a deducted advance in the approved salary. Do not record it again.')
      setPaymentFeedback({id: calculation.id, text: 'This staff member already has a deducted advance in the approved salary. Do not record it again.', ok: false})
      return
    }
    if (calculation.manual_deduction > 0 && !draft.advanceAcknowledged) {
      setError('Confirm that this payment is a new salary balance payment, not the advance already deducted.')
      setPaymentFeedback({id: calculation.id, text: 'Confirm that this payment is a new salary balance payment, not the advance already deducted.', ok: false})
      return
    }

    setPendingKey(`record:${calculation.id}`)
    setMessage(null)
    setError(null)

    try {
      const payload = await post({
        action: 'record',
        approvalCalculationId: calculation.id,
        paymentPurpose: draft.paymentPurpose,
        advanceAcknowledged: draft.advanceAcknowledged,
        amount,
        paymentMethod: draft.paymentMethod,
        paymentDate: draft.paymentDate,
        reference: draft.reference.trim() || null,
        note: draft.note.trim() || null,
      })

      setMessage(
        `Salary payment recorded for ${calculation.staff_name_snapshot}. Remaining: ${money(Number(payload.remainingDue ?? 0))}.`
      )
      setPaymentFeedback({id: calculation.id, text: `Payment recorded. Remaining: ${money(Number(payload.remainingDue ?? 0))}.`, ok: true})
      router.refresh()
    } catch (caught: any) {
      setError(caught?.message ?? 'Failed to record salary payment.')
      setPaymentFeedback({id: calculation.id, text: caught?.message ?? 'Failed to record salary payment.', ok: false})
    } finally {
      setPendingKey(null)
    }
  }

  async function reversePayment(payment: SalaryPayment) {
    const reason = reversalReason.trim()
    if (reason.length < 3) {
      setError('A reason is required to reverse a salary payment.')
      return
    }

    setPendingKey(`reverse:${payment.id}`)
    setMessage(null)
    setError(null)

    try {
      await post({
        action: 'reverse',
        paymentId: payment.id,
        reason,
      })
      setMessage(
        `Payment of ${money(payment.amount)} for ${payment.staff_name_snapshot} was reversed. The original ledger row remains preserved.`
      )
      setReversingPaymentId(null)
      setReversalReason('')
      router.refresh()
    } catch (caught: any) {
      setError(caught?.message ?? 'Failed to reverse salary payment.')
    } finally {
      setPendingKey(null)
    }
  }

  async function closePaymentCycle() {
    if (!currentVersion) return

    if (calculations.length < 1) {
      setError('There are no approved staff salaries to close.')
      return
    }

    if (totals.remaining > 0.005 || totals.partial > 0 || totals.unpaid > 0) {
      setError('Every salary must be fully paid before payment closeout.')
      return
    }

    setPendingKey('closeout')
    setMessage(null)
    setError(null)

    try {
      const payload = await postCloseout({
        action: 'close',
        approvalVersionId: currentVersion.id,
        note: closeoutNote.trim() || null,
      })

      setMessage(
        `Payment cycle closed for Approval Version ${currentVersion.version_no}. ${money(Number(payload.paidTotal ?? totals.paid))} is locked in the payment ledger.`
      )
      setCloseoutNote('')
      router.refresh()
    } catch (caught: any) {
      setError(caught?.message ?? 'Failed to close the payment cycle.')
    } finally {
      setPendingKey(null)
    }
  }

  async function reopenPaymentCloseout(closeout: PaymentCloseout) {
    const reason = closeoutReopenReason.trim()
    if (reason.length < 3) {
      setError('A reason is required to reopen the payment closeout.')
      return
    }

    setPendingKey(`reopen-closeout:${closeout.id}`)
    setMessage(null)
    setError(null)

    try {
      await postCloseout({
        action: 'reopen',
        closeoutId: closeout.id,
        reason,
      })
      setMessage(
        `Payment closeout for Approval Version ${closeout.approval_version_no} was reopened. Payment corrections are available again.`
      )
      setReopeningCloseoutId(null)
      setCloseoutReopenReason('')
      router.refresh()
    } catch (caught: any) {
      setError(caught?.message ?? 'Failed to reopen the payment closeout.')
    } finally {
      setPendingKey(null)
    }
  }

  return (
    <div className="space-y-5">
      <section className="rounded-2xl border border-black/10 bg-white p-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <div className="text-xs font-semibold uppercase tracking-[0.12em] text-[hsl(var(--muted))]">
              Payroll month
            </div>
            <div className="mt-1 text-xl font-bold">{monthLabel(monthStart)}</div>
          </div>

          <form className="flex items-end gap-2" action="/admin/staff-payroll/payments" method="get">
            <label className="text-xs font-medium text-[hsl(var(--muted))]">
              Change month
              <input
                type="month"
                name="month"
                min="2026-08"
                defaultValue={monthStart.slice(0, 7)}
                className="mt-1 block rounded-xl border border-black/10 bg-white px-3 py-2 text-sm"
              />
            </label>
            <button
              type="submit"
              className="rounded-xl border border-black bg-black px-3 py-2 text-sm font-semibold text-white"
            >
              Open
            </button>
          </form>
        </div>
      </section>

      {message ? (
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">
          {message}
        </div>
      ) : null}

      {error ? (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
          {error}
        </div>
      ) : null}

      {!currentVersion ? (
        <section className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">
          <div className="font-semibold">No currently approved payroll for this month</div>
          <div className="mt-1 text-xs">
            Salary payments can only be recorded against the current Approved & Locked payroll version. Previous version history remains visible below.
          </div>
        </section>
      ) : (
        <>
          <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-2xl border border-black/10 bg-white p-4">
              <div className="text-xs text-[hsl(var(--muted))]">Approved payroll</div>
              <div className="mt-1 text-xl font-bold">{money(totals.approved)}</div>
              <div className="mt-1 text-xs text-[hsl(var(--muted))]">Version {currentVersion.version_no}</div>
            </div>
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4">
              <div className="text-xs text-emerald-900/70">Paid</div>
              <div className="mt-1 text-xl font-bold text-emerald-900">{money(totals.paid)}</div>
              <div className="mt-1 text-xs text-emerald-900/70">{totals.paidStaff} staff paid</div>
            </div>
            <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4">
              <div className="text-xs text-amber-900/70">Remaining</div>
              <div className="mt-1 text-xl font-bold text-amber-950">{money(totals.remaining)}</div>
              <div className="mt-1 text-xs text-amber-900/70">{totals.partial} partial · {totals.unpaid} unpaid</div>
            </div>
            <div className="rounded-2xl border border-black/10 bg-white p-4">
              <div className="text-xs text-[hsl(var(--muted))]">Approved</div>
              <div className="mt-1 text-sm font-semibold">{dateTimeLabel(currentVersion.approved_at)}</div>
              <div className="mt-1 text-xs text-[hsl(var(--muted))]">by {currentVersion.approved_by_name_snapshot}</div>
            </div>
          </section>

          {currentCloseout ? (
            <section className="rounded-3xl border border-emerald-200 bg-emerald-50 p-4 sm:p-5">
              <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-full bg-emerald-700 px-2.5 py-1 text-[11px] font-bold text-white">
                      Payment cycle closed
                    </span>
                    <span className="text-xs font-semibold text-emerald-900">
                      Approval Version {currentCloseout.approval_version_no}
                    </span>
                  </div>
                  <h2 className="mt-2 text-lg font-bold text-emerald-950">Monthly payment closeout</h2>
                  <p className="mt-1 max-w-3xl text-sm text-emerald-950/80">
                    All approved salaries were settled and the salary-payment ledger is now locked. Recording or reversing payments requires an explicit closeout reopen first.
                  </p>
                  <div className="mt-3 grid gap-2 text-xs text-emerald-950/80 sm:grid-cols-2 lg:grid-cols-4">
                    <div><span className="font-semibold">Paid total:</span> {money(currentCloseout.active_payment_total)}</div>
                    <div><span className="font-semibold">Payments:</span> {currentCloseout.active_payment_count}</div>
                    <div><span className="font-semibold">Staff:</span> {currentCloseout.staff_count}</div>
                    <div><span className="font-semibold">Closed:</span> {dateTimeLabel(currentCloseout.closed_at)}</div>
                  </div>
                  <div className="mt-2 text-xs text-emerald-950/80">
                    Closed by {currentCloseout.closed_by_name_snapshot}
                    {currentCloseout.closeout_note ? ` · Note: ${currentCloseout.closeout_note}` : ''}
                  </div>
                </div>

                {canWrite ? (
                  reopeningCloseoutId === currentCloseout.id ? (
                    <div className="w-full max-w-md rounded-2xl border border-emerald-300 bg-white p-3 lg:w-96">
                      <div className="text-xs font-semibold">Reopen payment closeout</div>
                      <p className="mt-1 text-xs text-[hsl(var(--muted))]">
                        This unlocks payment corrections only. The payroll approval remains locked.
                      </p>
                      <textarea
                        value={closeoutReopenReason}
                        onChange={(event) => setCloseoutReopenReason(event.target.value)}
                        rows={3}
                        maxLength={1000}
                        placeholder="Mandatory reason…"
                        className="mt-3 w-full rounded-xl border border-black/10 bg-white px-3 py-2 text-sm"
                      />
                      <div className="mt-2 flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setReopeningCloseoutId(null)
                            setCloseoutReopenReason('')
                          }}
                          disabled={pendingKey === `reopen-closeout:${currentCloseout.id}`}
                          className="rounded-xl border border-black/10 px-3 py-2 text-xs font-semibold disabled:opacity-50"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          onClick={() => reopenPaymentCloseout(currentCloseout)}
                          disabled={
                            pendingKey === `reopen-closeout:${currentCloseout.id}` ||
                            closeoutReopenReason.trim().length < 3
                          }
                          className="rounded-xl border border-amber-700 bg-amber-700 px-3 py-2 text-xs font-semibold text-white disabled:opacity-50"
                        >
                          {pendingKey === `reopen-closeout:${currentCloseout.id}`
                            ? 'Reopening…'
                            : 'Confirm reopen'}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setReopeningCloseoutId(currentCloseout.id)
                        setCloseoutReopenReason('')
                        setError(null)
                      }}
                      className="rounded-xl border border-amber-700 bg-white px-4 py-2 text-sm font-semibold text-amber-800 hover:bg-amber-50"
                    >
                      Reopen payment closeout
                    </button>
                  )
                ) : null}
              </div>
            </section>
          ) : closeoutReady ? (
            <section className="rounded-3xl border border-black/10 bg-white p-4 sm:p-5">
              <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-emerald-800">
                      Ready to close
                    </span>
                    <span className="text-xs text-[hsl(var(--muted))]">All approved salaries are fully paid</span>
                  </div>
                  <h2 className="mt-2 text-lg font-bold">Payment closeout</h2>
                  <p className="mt-1 max-w-3xl text-sm text-[hsl(var(--muted))]">
                    Closing freezes the payment ledger for Approval Version {currentVersion.version_no}. It does not change the approved payroll calculation.
                  </p>
                </div>

                {canWrite ? (
                  <div className="w-full max-w-md lg:w-96">
                    <label className="text-xs font-medium">
                      Closeout note
                      <textarea
                        value={closeoutNote}
                        onChange={(event) => setCloseoutNote(event.target.value)}
                        rows={2}
                        maxLength={2000}
                        placeholder="Optional"
                        className="mt-1 w-full rounded-xl border border-black/10 bg-white px-3 py-2 text-sm"
                      />
                    </label>
                    <button
                      type="button"
                      onClick={closePaymentCycle}
                      disabled={pendingKey === 'closeout'}
                      className="mt-2 w-full rounded-xl border border-black bg-black px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
                    >
                      {pendingKey === 'closeout' ? 'Closing…' : 'Close payment cycle'}
                    </button>
                  </div>
                ) : null}
              </div>
            </section>
          ) : (
            <section className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">
              <div className="font-semibold">Payment closeout pending</div>
              <div className="mt-1 text-xs">
                Closeout becomes available only after every approved salary is fully settled. Remaining: {money(totals.remaining)} · {totals.partial} partial · {totals.unpaid} unpaid.
              </div>
            </section>
          )}

          {!canWrite ? (
            <div className="rounded-2xl border border-sky-200 bg-sky-50 p-3 text-sm text-sky-950">
              <div className="font-semibold">Read-only access</div>
              <div className="mt-1 text-xs">Admin can view payroll, payment closeout history and salary statements only. Only Super Admin can change salary settings, calculate/approve payroll, record/reverse salary payments, or close/reopen the payment cycle.</div>
            </div>
          ) : null}

          <section className="space-y-3">
            <div>
              <h2 className="text-lg font-bold">Staff payment status</h2>
              <p className="mt-1 text-sm text-[hsl(var(--muted))]">
                Payments are linked to immutable Approval Version {currentVersion.version_no}.
              </p>
            </div>

            {calculations.map((calculation) => {
              const staffPayments = currentPayments.filter(
                (payment) => payment.approval_calculation_id === calculation.id
              )
              const activePayments = staffPayments.filter((payment) => payment.status === 'active')
              const paid = activePayments.reduce((sum, payment) => sum + payment.amount, 0)
              const remaining = Math.max(0, calculation.calculated_salary - paid)
              const status = statusFor(calculation.calculated_salary, paid)
              const draft = drafts[calculation.id]

              return (
                <article key={calculation.id} className="rounded-3xl border border-black/10 bg-white p-4 sm:p-5">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-lg font-bold">{calculation.staff_name_snapshot}</h3>
                        <span className="rounded-full border border-black/10 bg-black/[0.02] px-2 py-1 text-xs">
                          {roleLabel(calculation.staff_role_snapshot)}
                        </span>
                        <span className={`rounded-full border px-2 py-1 text-xs font-semibold ${statusClass(status, calculation.calculated_salary)}`}>
                          {statusLabel(status, calculation.calculated_salary)}
                        </span>
                      </div>
                      <div className="mt-2 text-xs text-[hsl(var(--muted))]">
                        {number(calculation.weighted_hours)} weighted hours · Task pay {money(calculation.task_compensation)}{Math.abs(calculation.dynamic_task_supplement - calculation.task_compensation) > 0.009 ? ` · Dynamic supplement ${money(calculation.dynamic_task_supplement)}` : ''}{calculation.performance_bonus ? ` · Legacy bonus ${money(calculation.performance_bonus)}` : ''}
                      </div>
                      <div className="mt-1 text-xs text-[hsl(var(--muted))]">
                        Salary before adjustments {money(calculation.salary_before_adjustments)} · Monthly bonuses + {money(calculation.manual_bonus)} · Deductions − {money(calculation.manual_deduction)}
                      </div>
                    </div>

                    <div className="space-y-2 sm:min-w-[330px]">
                      <div className="grid grid-cols-3 gap-2 text-right">
                        <div>
                          <div className="text-[11px] text-[hsl(var(--muted))]">Due</div>
                          <div className="font-bold">{money(calculation.calculated_salary)}</div>
                        </div>
                        <div>
                          <div className="text-[11px] text-[hsl(var(--muted))]">Paid</div>
                          <div className="font-bold text-emerald-700">{money(paid)}</div>
                        </div>
                        <div>
                          <div className="text-[11px] text-[hsl(var(--muted))]">Remaining</div>
                          <div className="font-bold text-amber-800">{money(remaining)}</div>
                        </div>
                      </div>
                      <div className="flex justify-end">
                        <a
                          href={`/api/staff-payroll/statements/${calculation.id}/download`}
                          className="inline-flex items-center rounded-xl border border-black/10 bg-white px-3 py-2 text-xs font-semibold hover:bg-black/[0.03]"
                        >
                          Download salary statement
                        </a>
                      </div>
                    </div>
                  </div>

                  {calculation.adjustment_breakdown.length ? (
                    <details className="mt-4 rounded-2xl border border-black/10 p-3">
                      <summary className="cursor-pointer text-xs font-semibold">
                        Approved bonuses & deductions · net {calculation.net_manual_adjustment >= 0 ? '+' : '−'} {money(Math.abs(calculation.net_manual_adjustment))}
                      </summary>
                      <div className="mt-3 space-y-2">
                        {calculation.adjustment_breakdown.map((item) => (
                          <div key={item.adjustment_id} className="flex flex-col gap-1 rounded-xl bg-black/[0.025] p-2 text-xs sm:flex-row sm:items-center sm:justify-between">
                            <div><span className="font-medium">{item.reason}</span><span className="text-[hsl(var(--muted))]"> · {item.adjustment_type === 'bonus' ? 'Bonus' : 'Deduction'}</span></div>
                            <div className={item.adjustment_type === 'bonus' ? 'font-semibold text-emerald-800' : 'font-semibold text-rose-800'}>{item.adjustment_type === 'bonus' ? '+' : '−'} {money(item.amount)}</div>
                          </div>
                        ))}
                      </div>
                    </details>
                  ) : null}

                  {staffPayments.length ? (
                    <div className="mt-4 space-y-2">
                      <div className="text-xs font-semibold uppercase tracking-wide text-[hsl(var(--muted))]">Payment history</div>
                      {staffPayments.map((payment) => (
                        <div
                          key={payment.id}
                          className={
                            'rounded-2xl border p-3 text-sm ' +
                            (payment.status === 'reversed'
                              ? 'border-slate-200 bg-slate-50 text-slate-600'
                              : 'border-emerald-200 bg-emerald-50/60')
                          }
                        >
                          <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                            <div>
                              <div className="font-semibold">
                                {money(payment.amount)} · {methodLabel(payment.payment_method)} · {payment.payment_date}
                              </div>
                              <div className="mt-1 text-xs">
                                Recorded by {payment.recorded_by_name_snapshot} · {dateTimeLabel(payment.recorded_at)}
                              </div>
                              {payment.reference ? <div className="mt-1 text-xs">Reference: {payment.reference}</div> : null}
                              {payment.note ? <div className="mt-1 text-xs">Note: {payment.note}</div> : null}
                              {payment.status === 'reversed' ? (
                                <div className="mt-2 rounded-xl border border-slate-200 bg-white p-2 text-xs">
                                  <strong>Reversed:</strong> {payment.reversal_reason || '—'} · {dateTimeLabel(payment.reversed_at)}
                                  {payment.reversed_by_name_snapshot ? ` · by ${payment.reversed_by_name_snapshot}` : ''}
                                </div>
                              ) : null}
                            </div>

                            {canWrite && !currentCloseout && payment.status === 'active' ? (
                              reversingPaymentId === payment.id ? (
                                <div className="w-full max-w-sm space-y-2 sm:w-80">
                                  <textarea
                                    value={reversalReason}
                                    onChange={(event) => setReversalReason(event.target.value)}
                                    rows={2}
                                    placeholder="Reason for reversal…"
                                    className="w-full rounded-xl border border-black/10 bg-white px-3 py-2 text-xs"
                                  />
                                  <div className="flex gap-2 justify-end">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setReversingPaymentId(null)
                                        setReversalReason('')
                                      }}
                                      disabled={pendingKey === `reverse:${payment.id}`}
                                      className="rounded-xl border border-black/10 px-3 py-2 text-xs font-semibold"
                                    >
                                      Cancel
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => reversePayment(payment)}
                                      disabled={pendingKey === `reverse:${payment.id}` || reversalReason.trim().length < 3}
                                      className="rounded-xl border border-rose-700 bg-rose-700 px-3 py-2 text-xs font-semibold text-white disabled:opacity-50"
                                    >
                                      {pendingKey === `reverse:${payment.id}` ? 'Reversing…' : 'Confirm reversal'}
                                    </button>
                                  </div>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setReversingPaymentId(payment.id)
                                    setReversalReason('')
                                    setError(null)
                                  }}
                                  className="rounded-xl border border-rose-200 px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50"
                                >
                                  Reverse payment
                                </button>
                              )
                            ) : null}
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : null}

                  {canWrite && !currentCloseout && remaining > 0.005 && draft ? (
                    <div className="mt-4 rounded-2xl border border-black/10 bg-black/[0.015] p-3">
                      <div className="text-xs font-semibold uppercase tracking-wide text-[hsl(var(--muted))]">Record salary payment</div>
                      {calculation.manual_deduction > 0 ? (
                        <div className="mt-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950">
                          <strong>{money(calculation.manual_deduction)} of salary advances already deducted from this approved salary.</strong>
                          {' '}The amount due is NET of this historical advance. Never enter the same advance as a payment again.
                        </div>
                      ) : null}
                      <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                        <label className="text-xs font-medium">
                          Payment purpose
                          <select value={draft.paymentPurpose}
                            onChange={(event)=>updateDraft(calculation.id,{paymentPurpose:event.target.value as PaymentDraft['paymentPurpose'],advanceAcknowledged:false})}
                            className="mt-1 w-full rounded-xl border border-black/10 bg-white px-3 py-2 text-sm">
                            <option value="salary_balance">New payment of approved salary balance</option>
                            {calculation.manual_deduction <= 0 ? <option value="prior_advance">Earlier salary advance (not deducted)</option> : null}
                          </select>
                        </label>
                        <label className="text-xs font-medium">
                          Amount (EGP)
                          <input
                            type="number"
                            min="0.01"
                            max={remaining}
                            step="0.01"
                            value={draft.amount}
                            onChange={(event) => updateDraft(calculation.id, { amount: event.target.value })}
                            className="mt-1 w-full rounded-xl border border-black/10 bg-white px-3 py-2 text-sm"
                          />
                        </label>
                        <label className="text-xs font-medium">
                          Method
                          <select
                            value={draft.paymentMethod}
                            onChange={(event) => updateDraft(calculation.id, { paymentMethod: event.target.value as PaymentDraft['paymentMethod'] })}
                            className="mt-1 w-full rounded-xl border border-black/10 bg-white px-3 py-2 text-sm"
                          >
                            <option value="bank_transfer">Bank Transfer</option>
                            <option value="instapay">Instapay</option>
                            <option value="cash">Cash</option>
                          </select>
                        </label>
                        <label className="text-xs font-medium">
                          Payment date
                          <input
                            type="date"
                            max={today}
                            value={draft.paymentDate}
                            onChange={(event) => updateDraft(calculation.id, { paymentDate: event.target.value })}
                            className="mt-1 w-full rounded-xl border border-black/10 bg-white px-3 py-2 text-sm"
                          />
                        </label>
                        <label className="text-xs font-medium">
                          Reference
                          <input
                            value={draft.reference}
                            onChange={(event) => updateDraft(calculation.id, { reference: event.target.value })}
                            placeholder="Optional"
                            className="mt-1 w-full rounded-xl border border-black/10 bg-white px-3 py-2 text-sm"
                          />
                        </label>
                        <label className="text-xs font-medium">
                          Note
                          <input
                            value={draft.note}
                            onChange={(event) => updateDraft(calculation.id, { note: event.target.value })}
                            placeholder="Optional"
                            className="mt-1 w-full rounded-xl border border-black/10 bg-white px-3 py-2 text-sm"
                          />
                        </label>
                      </div>
                      {calculation.manual_deduction > 0 ? (
                        <label className="mt-3 flex items-start gap-2 text-xs text-amber-950">
                          <input type="checkbox" checked={draft.advanceAcknowledged}
                            onChange={event=>updateDraft(calculation.id,{advanceAcknowledged:event.target.checked})}/>
                          I confirm this is a NEW payment, not any of the {money(calculation.manual_deduction)} advance already deducted.
                        </label>
                      ) : null}
                      <div className="mt-3 flex justify-end">
                        {paymentFeedback?.id === calculation.id ? (
                          <p role="status" className={paymentFeedback.ok ? 'text-sm text-emerald-700' : 'text-sm text-red-700'}>{paymentFeedback.text}</p>
                        ) : null}
                        <button
                          type="button"
                          onClick={() => recordPayment(calculation)}
                          disabled={Boolean(pendingKey) || (calculation.manual_deduction > 0 && !draft.advanceAcknowledged)}
                          className="rounded-xl border border-black bg-black px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
                        >
                          {pendingKey === `record:${calculation.id}` ? 'Recording…' : 'Record payment'}
                        </button>
                      </div>
                    </div>
                  ) : null}
                </article>
              )
            })}
          </section>
        </>
      )}

      {closeouts.length ? (
        <section className="rounded-3xl border border-black/10 bg-white p-4 sm:p-5">
          <div>
            <h2 className="text-lg font-bold">Payment closeout history</h2>
            <p className="mt-1 text-sm text-[hsl(var(--muted))]">
              Closeout and exceptional reopen events are preserved for every approval version.
            </p>
          </div>

          <div className="mt-4 space-y-3">
            {closeouts.map((closeout) => (
              <div
                key={closeout.id}
                className={
                  'rounded-2xl border p-4 ' +
                  (closeout.status === 'closed'
                    ? 'border-emerald-200 bg-emerald-50/60'
                    : 'border-amber-200 bg-amber-50/60')
                }
              >
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold">Approval Version {closeout.approval_version_no}</span>
                      <span
                        className={
                          'rounded-full px-2 py-0.5 text-[10px] font-bold ' +
                          (closeout.status === 'closed'
                            ? 'bg-emerald-700 text-white'
                            : 'bg-amber-700 text-white')
                        }
                      >
                        {closeout.status === 'closed' ? 'Closed' : 'Reopened'}
                      </span>
                    </div>
                    <div className="mt-1 text-xs text-[hsl(var(--muted))]">
                      Closed {dateTimeLabel(closeout.closed_at)} by {closeout.closed_by_name_snapshot}
                    </div>
                    {closeout.closeout_note ? (
                      <div className="mt-2 text-xs">Closeout note: {closeout.closeout_note}</div>
                    ) : null}
                  </div>

                  <div className="grid grid-cols-3 gap-4 text-left text-xs sm:text-right">
                    <div>
                      <div className="text-[hsl(var(--muted))]">Paid total</div>
                      <div className="font-semibold">{money(closeout.active_payment_total)}</div>
                    </div>
                    <div>
                      <div className="text-[hsl(var(--muted))]">Payments</div>
                      <div className="font-semibold">{closeout.active_payment_count}</div>
                    </div>
                    <div>
                      <div className="text-[hsl(var(--muted))]">Staff</div>
                      <div className="font-semibold">{closeout.staff_count}</div>
                    </div>
                  </div>
                </div>

                {closeout.status === 'reopened' ? (
                  <div className="mt-3 rounded-xl border border-amber-200 bg-white p-3 text-xs text-amber-950">
                    <div className="font-semibold">
                      Reopened {dateTimeLabel(closeout.reopened_at)}
                      {closeout.reopened_by_name_snapshot
                        ? ` by ${closeout.reopened_by_name_snapshot}`
                        : ''}
                    </div>
                    <div className="mt-1">Reason: {closeout.reopen_reason || '—'}</div>
                  </div>
                ) : null}
              </div>
            ))}
          </div>
        </section>
      ) : null}

      <section className="rounded-3xl border border-black/10 bg-white p-4 sm:p-5">
        <div>
          <h2 className="text-lg font-bold">Month payment ledger</h2>
          <p className="mt-1 text-sm text-[hsl(var(--muted))]">
            Full history across every approval version for {monthLabel(monthStart)}. Reversed payments remain visible permanently.
          </p>
        </div>

        {payments.length ? (
          <div className="mt-4 overflow-x-auto">
            <table className="min-w-full text-left text-sm">
              <thead className="border-b border-black/10 text-xs text-[hsl(var(--muted))]">
                <tr>
                  <th className="px-2 py-2">Version</th>
                  <th className="px-2 py-2">Staff</th>
                  <th className="px-2 py-2">Date</th>
                  <th className="px-2 py-2">Method</th>
                  <th className="px-2 py-2 text-right">Amount</th>
                  <th className="px-2 py-2">Status</th>
                </tr>
              </thead>
              <tbody>
                {payments.map((payment) => (
                  <tr key={payment.id} className="border-b border-black/5 last:border-b-0">
                    <td className="px-2 py-3">V{payment.approval_version_no}</td>
                    <td className="px-2 py-3 font-medium">{payment.staff_name_snapshot}</td>
                    <td className="px-2 py-3">{payment.payment_date}</td>
                    <td className="px-2 py-3">{methodLabel(payment.payment_method)}</td>
                    <td className="px-2 py-3 text-right font-semibold">{money(payment.amount)}</td>
                    <td className="px-2 py-3">
                      <span className={payment.status === 'reversed' ? 'text-slate-500' : 'font-semibold text-emerald-700'}>
                        {payment.status === 'reversed' ? 'Reversed' : 'Active'}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="mt-4 rounded-2xl border border-dashed border-black/10 p-6 text-center text-sm text-[hsl(var(--muted))]">
            No salary payments recorded for this month yet.
          </div>
        )}
      </section>

      {versions.length > 0 ? (
        <section className="rounded-2xl border border-black/10 bg-white p-4 text-xs text-[hsl(var(--muted))]">
          Approval history: {versions.map((version) => `V${version.version_no}`).join(' · ')}. Salary payments can only be added to the current approved version.
        </section>
      ) : null}
    </div>
  )
}
