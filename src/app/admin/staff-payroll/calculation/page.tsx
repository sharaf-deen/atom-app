// Staff Payroll â€” Hybrid Official Engine 1C
export const dynamic = 'force-dynamic'
export const revalidate = 0

import { redirect } from 'next/navigation'
import AccessDeniedCard from '@/components/AccessDeniedCard'
import StaffPayrollCalculationManager from '@/components/staff-payroll/StaffPayrollCalculationManager'
import StaffPayrollHybridOfficialManager from '@/components/staff-payroll/StaffPayrollHybridOfficialManager'
import { getSessionUser } from '@/lib/session'
import { getSupabaseAdminClientCached } from '@/lib/requestCache'

const STAFF_ROLES = [
  'assistant_coach',
  'coach',
  'head_coach',
  'reception',
  'admin',
  'super_admin',
]

function getOne(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value
}

function parsePercent(value: string | undefined) {
  if (value === undefined || value.trim() === '') return undefined
  const parsed = Number(value)
  return Number.isFinite(parsed) && parsed >= 0 && parsed <= 100 ? parsed : undefined
}

function cairoYearMonth() {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Africa/Cairo',
    year: 'numeric',
    month: '2-digit',
  }).formatToParts(new Date())

  const year = Number(parts.find((part) => part.type === 'year')?.value)
  const month = Number(parts.find((part) => part.type === 'month')?.value)

  if (!year || !month) {
    const now = new Date()
    return { year: now.getUTCFullYear(), month: now.getUTCMonth() + 1 }
  }

  return { year, month }
}

function previousCairoMonth() {
  const { year, month } = cairoYearMonth()
  const date = new Date(Date.UTC(year, month - 2, 1))
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`
}

function normalizeClosedMonth(value: string | undefined) {
  const fallback = previousCairoMonth()
  if (!value || !/^\d{4}-\d{2}$/.test(value)) return fallback

  const [yearRaw, monthRaw] = value.split('-')
  const year = Number(yearRaw)
  const month = Number(monthRaw)
  if (year < 2000 || year > 2200 || month < 1 || month > 12) return fallback

  const normalized = `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}`
  if (normalized < '2026-08') return '2026-08'
  if (normalized > previousCairoMonth()) return fallback
  return normalized
}

export default async function StaffPayrollCalculationPage({
  searchParams,
}: {
  searchParams?: { [key: string]: string | string[] | undefined }
}) {
  const me = await getSessionUser()
  if (!me) redirect('/login?next=/admin/staff-payroll/calculation')

  const canView = me.role === 'admin' || me.role === 'super_admin'
  const canWrite = me.role === 'super_admin'

  if (!canView) {
    return (
      <main className="p-6">
        <h1 className="text-2xl font-bold">Staff Payroll · Salary Calculation</h1>
        <div className="mt-4 max-w-2xl">
          <AccessDeniedCard
            title="Forbidden"
            message="Only Admin / Super Admin can access Staff Payroll salary calculations."
            nextPath="/admin/staff-payroll/calculation"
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
        <h1 className="text-2xl font-bold">Staff Payroll Â· Salary Calculation</h1>
        <p className="mt-3 text-sm text-rose-700">
          Server env missing: NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY
        </p>
      </main>
    )
  }

  const selectedMonth = normalizeClosedMonth(getOne(searchParams?.month))
  const monthStart = `${selectedMonth}-01`
  const initialVariablePayrollPercent = parsePercent(getOne(searchParams?.variable))
  const initialSafetyReservePercent = parsePercent(getOne(searchParams?.reserve))
  const scenarioPrefill = getOne(searchParams?.from) === 'simulator'

  const [
    staffResult,
    payrollRolesResult,
    compensationResult,
    snapshotResult,
    approvalVersionsResult,
    reopenEventsResult,
  ] = await Promise.all([
    admin
      .from('profiles')
      .select('user_id,email,first_name,last_name,role')
      .in('role', STAFF_ROLES)
      .order('first_name', { ascending: true })
      .order('last_name', { ascending: true }),
    admin
      .from('staff_payroll_staff_profiles')
      .select('staff_user_id,primary_role,employment_status')
      .limit(10000),
    admin
      .from('staff_compensation_rate_periods')
      .select('id,staff_user_id,effective_from,effective_until,fixed_monthly_base,weighted_hour_rate,bonus_eligible,updated_at,staff_compensation_task_rates(task_id)')
      .lte('effective_from', monthStart)
      .or(`effective_until.is.null,effective_until.gt.${monthStart}`)
      .order('updated_at', { ascending: false }),
    admin
      .from('staff_payroll_monthly_snapshots')
      .select(
        'id,month_start,status,admin_salary_caps,eligible_revenue_scope,rate_model,bonus_pool_percent,variable_payroll_percent,safety_reserve_percent,safety_reserve_amount,coach_session_rate,head_coach_session_rate,coach_session_count,head_coach_session_count,guaranteed_coaching_payroll,membership_revenue,membership_payment_count,paid_membership_refunds,paid_membership_refund_count,net_membership_revenue,eligible_operating_expenses,eligible_expense_count,excluded_payroll_expenses,excluded_payroll_expense_count,operating_result_before_payroll,guaranteed_payroll,fixed_base_payroll,minimum_task_payroll,available_result_after_guaranteed_payroll,performance_bonus_pool,dynamic_task_supplement_pool,variable_payroll_pool,variable_pool_weighted_hours,variable_weighted_hour_value,salary_before_adjustments_total,manual_bonus_total,manual_deduction_total,net_manual_adjustment_total,calculated_payroll_total,staff_count,missing_hours_task_count,unconfigured_staff_count,calculated_at,source_data_as_of,approval_version_no,approved_at,approved_by,last_reopened_at,last_reopened_by,last_reopen_reason,financial_source_hash,task_source_hash,compensation_source_hash,staff_source_hash,draft_snapshot_hash,draft_calculation_hash'
      )
      .eq('month_start', monthStart)
      .maybeSingle(),
    admin
      .from('staff_payroll_approval_versions')
      .select(
        'id,snapshot_id,month_start,version_no,approved_at,approved_by,approved_by_name_snapshot,approval_note,calculated_payroll_total,staff_count'
      )
      .eq('month_start', monthStart)
      .order('version_no', { ascending: false }),
    admin
      .from('staff_payroll_reopen_events')
      .select(
        'id,snapshot_id,approval_version_id,month_start,reopened_at,reopened_by,reopened_by_name_snapshot,reason'
      )
      .eq('month_start', monthStart)
      .order('reopened_at', { ascending: false }),
  ])

  const loadError =
    staffResult.error?.message ||
    payrollRolesResult.error?.message ||
    compensationResult.error?.message ||
    snapshotResult.error?.message ||
    approvalVersionsResult.error?.message ||
    reopenEventsResult.error?.message ||
    ''

  const migrationMissing =
    loadError.includes('staff_compensation_profiles') ||
    loadError.includes('staff_compensation_rate_periods') ||
    loadError.includes('compensation_rate_period_id') ||
    loadError.includes('staff_payroll_monthly_snapshots') ||
    loadError.includes('staff_payroll_monthly_calculations') ||
    loadError.includes('minimum_task_compensation') ||
    loadError.includes('rate_model') ||
    loadError.includes('variable_payroll_percent') ||
    loadError.includes('salary_before_adjustments') ||
    loadError.includes('staff_payroll_approval_versions') ||
    loadError.includes('staff_payroll_reopen_events') ||
    loadError.includes('financial_source_hash') ||
    loadError.includes('coach_session_rate') ||
    loadError.includes('guaranteed_coaching_payroll') ||
    loadError.toLowerCase().includes('does not exist')

  let calculationsResult: any = { data: [], error: null }
  if (!migrationMissing && snapshotResult.data?.id) {
    calculationsResult = await admin
      .from('staff_payroll_monthly_calculations')
      .select(
        'id,snapshot_id,month_start,staff_user_id,staff_name_snapshot,staff_role_snapshot,compensation_configured,compensation_rate_period_id,compensation_effective_from,compensation_effective_until,fixed_monthly_base,weighted_hour_rate,bonus_eligible,active_task_count,missing_hours_task_count,actual_hours,weighted_hours,coaching_sessions,coaching_session_rate,coaching_guarantee,non_coaching_weighted_hours,non_coaching_variable_pay,task_compensation,minimum_task_compensation,dynamic_task_supplement,dynamic_weight_share_percent,guaranteed_compensation,bonus_weight_share_percent,performance_bonus,salary_before_adjustments,manual_bonus,manual_deduction,net_manual_adjustment,calculated_salary,adjustment_breakdown,task_rate_breakdown,updated_at'
      )
      .eq('snapshot_id', snapshotResult.data.id)
      .order('staff_name_snapshot', { ascending: true })
  }

  const calculationError = calculationsResult.error?.message || ''

  const staffProfiles = ((staffResult.data ?? []) as any[]).map((row) => ({
    user_id: String(row.user_id),
    email: row.email ? String(row.email) : null,
    first_name: row.first_name ? String(row.first_name) : null,
    last_name: row.last_name ? String(row.last_name) : null,
    role: row.role ? String(row.role) : null,
  }))

  const compensationProfiles = ((compensationResult.data ?? []) as any[]).map(
    (row) => ({
      id: String(row.id),
      staff_user_id: String(row.staff_user_id),
      effective_from: String(row.effective_from),
      effective_until: row.effective_until ? String(row.effective_until) : null,
      fixed_monthly_base: Number(row.fixed_monthly_base ?? 0),
      weighted_hour_rate: Number(row.weighted_hour_rate ?? 0),
      bonus_eligible: Boolean(row.bonus_eligible),
      updated_at: row.updated_at ? String(row.updated_at) : null,
      task_override_count: Array.isArray(row.staff_compensation_task_rates)
        ? row.staff_compensation_task_rates.length
        : 0,
    })
  )

  const snapshot = snapshotResult.data
    ? {
        id: String(snapshotResult.data.id),
        month_start: String(snapshotResult.data.month_start),
        status: String(snapshotResult.data.status ?? 'draft'),
        eligible_revenue_scope: String(snapshotResult.data.eligible_revenue_scope ?? 'membership_only'),
        rate_model: String(snapshotResult.data.rate_model ?? 'legacy_performance_bonus'),
        admin_salary_caps: snapshotResult.data.admin_salary_caps &&
          typeof snapshotResult.data.admin_salary_caps === 'object'
          ? snapshotResult.data.admin_salary_caps as Record<string,number> : null,
        bonus_pool_percent: Number(snapshotResult.data.bonus_pool_percent ?? 0),
        variable_payroll_percent: Number(snapshotResult.data.variable_payroll_percent ?? snapshotResult.data.bonus_pool_percent ?? 0),
        safety_reserve_percent: Number(snapshotResult.data.safety_reserve_percent ?? 0),
        safety_reserve_amount: Number(snapshotResult.data.safety_reserve_amount ?? 0),
        coach_session_rate: Number(snapshotResult.data.coach_session_rate ?? 0),
        head_coach_session_rate: Number(snapshotResult.data.head_coach_session_rate ?? 0),
        coach_session_count: Number(snapshotResult.data.coach_session_count ?? 0),
        head_coach_session_count: Number(snapshotResult.data.head_coach_session_count ?? 0),
        guaranteed_coaching_payroll: Number(snapshotResult.data.guaranteed_coaching_payroll ?? 0),
        membership_revenue: Number(snapshotResult.data.membership_revenue ?? 0),
        membership_payment_count: Number(snapshotResult.data.membership_payment_count ?? 0),
        paid_membership_refunds: Number(snapshotResult.data.paid_membership_refunds ?? 0),
        paid_membership_refund_count: Number(snapshotResult.data.paid_membership_refund_count ?? 0),
        net_membership_revenue: Number(snapshotResult.data.net_membership_revenue ?? 0),
        eligible_operating_expenses: Number(snapshotResult.data.eligible_operating_expenses ?? 0),
        eligible_expense_count: Number(snapshotResult.data.eligible_expense_count ?? 0),
        excluded_payroll_expenses: Number(snapshotResult.data.excluded_payroll_expenses ?? 0),
        excluded_payroll_expense_count: Number(snapshotResult.data.excluded_payroll_expense_count ?? 0),
        operating_result_before_payroll: Number(snapshotResult.data.operating_result_before_payroll ?? 0),
        guaranteed_payroll: Number(snapshotResult.data.guaranteed_payroll ?? 0),
        fixed_base_payroll: Number(snapshotResult.data.fixed_base_payroll ?? snapshotResult.data.guaranteed_payroll ?? 0),
        minimum_task_payroll: Number(snapshotResult.data.minimum_task_payroll ?? 0),
        available_result_after_guaranteed_payroll: Number(snapshotResult.data.available_result_after_guaranteed_payroll ?? 0),
        performance_bonus_pool: Number(snapshotResult.data.performance_bonus_pool ?? 0),
        dynamic_task_supplement_pool: Number(snapshotResult.data.dynamic_task_supplement_pool ?? 0),
        variable_payroll_pool: Number(snapshotResult.data.variable_payroll_pool ?? snapshotResult.data.dynamic_task_supplement_pool ?? 0),
        variable_pool_weighted_hours: Number(snapshotResult.data.variable_pool_weighted_hours ?? 0),
        variable_weighted_hour_value: Number(snapshotResult.data.variable_weighted_hour_value ?? 0),
        salary_before_adjustments_total:
          Number(snapshotResult.data.salary_before_adjustments_total ?? 0) === 0 &&
          Number(snapshotResult.data.manual_bonus_total ?? 0) === 0 &&
          Number(snapshotResult.data.manual_deduction_total ?? 0) === 0
            ? Number(snapshotResult.data.calculated_payroll_total ?? 0)
            : Number(snapshotResult.data.salary_before_adjustments_total ?? 0),
        manual_bonus_total: Number(snapshotResult.data.manual_bonus_total ?? 0),
        manual_deduction_total: Number(snapshotResult.data.manual_deduction_total ?? 0),
        net_manual_adjustment_total: Number(snapshotResult.data.net_manual_adjustment_total ?? 0),
        calculated_payroll_total: Number(snapshotResult.data.calculated_payroll_total ?? 0),
        staff_count: Number(snapshotResult.data.staff_count ?? 0),
        missing_hours_task_count: Number(snapshotResult.data.missing_hours_task_count ?? 0),
        unconfigured_staff_count: Number(snapshotResult.data.unconfigured_staff_count ?? 0),
        calculated_at: String(snapshotResult.data.calculated_at),
        source_data_as_of: String(snapshotResult.data.source_data_as_of),
        approval_version_no: Number(snapshotResult.data.approval_version_no ?? 0),
        approved_at: snapshotResult.data.approved_at ? String(snapshotResult.data.approved_at) : null,
        approved_by: snapshotResult.data.approved_by ? String(snapshotResult.data.approved_by) : null,
        last_reopened_at: snapshotResult.data.last_reopened_at ? String(snapshotResult.data.last_reopened_at) : null,
        last_reopened_by: snapshotResult.data.last_reopened_by ? String(snapshotResult.data.last_reopened_by) : null,
        last_reopen_reason: snapshotResult.data.last_reopen_reason ? String(snapshotResult.data.last_reopen_reason) : null,
        integrity_ready: Boolean(
          snapshotResult.data.financial_source_hash &&
          snapshotResult.data.task_source_hash &&
          snapshotResult.data.compensation_source_hash &&
          snapshotResult.data.staff_source_hash &&
          snapshotResult.data.draft_snapshot_hash &&
          snapshotResult.data.draft_calculation_hash
        ),
      }
    : null

  const calculations = ((calculationsResult.data ?? []) as any[]).map((row) => {
    const calculatedSalary = Number(row.calculated_salary ?? 0)
    const manualBonus = Number(row.manual_bonus ?? 0)
    const manualDeduction = Number(row.manual_deduction ?? 0)
    const adjustmentBreakdown = Array.isArray(row.adjustment_breakdown) ? row.adjustment_breakdown : []
    const storedSalaryBefore = Number(row.salary_before_adjustments ?? 0)
    const salaryBeforeAdjustments =
      storedSalaryBefore === 0 && manualBonus === 0 && manualDeduction === 0 && !adjustmentBreakdown.length
        ? calculatedSalary
        : storedSalaryBefore

    return {
      id: String(row.id),
      snapshot_id: String(row.snapshot_id),
      month_start: String(row.month_start),
      staff_user_id: String(row.staff_user_id),
      staff_name_snapshot: String(row.staff_name_snapshot),
      staff_role_snapshot: row.staff_role_snapshot ? String(row.staff_role_snapshot) : null,
      compensation_configured: Boolean(row.compensation_configured),
      compensation_rate_period_id: row.compensation_rate_period_id ? String(row.compensation_rate_period_id) : null,
      compensation_effective_from: row.compensation_effective_from ? String(row.compensation_effective_from) : null,
      compensation_effective_until: row.compensation_effective_until ? String(row.compensation_effective_until) : null,
      fixed_monthly_base: Number(row.fixed_monthly_base ?? 0),
      weighted_hour_rate: Number(row.weighted_hour_rate ?? 0),
      bonus_eligible: Boolean(row.bonus_eligible),
      active_task_count: Number(row.active_task_count ?? 0),
      missing_hours_task_count: Number(row.missing_hours_task_count ?? 0),
      actual_hours: Number(row.actual_hours ?? 0),
      weighted_hours: Number(row.weighted_hours ?? 0),
      coaching_sessions: Number(row.coaching_sessions ?? 0),
      coaching_session_rate: Number(row.coaching_session_rate ?? 0),
      coaching_guarantee: Number(row.coaching_guarantee ?? 0),
      non_coaching_weighted_hours: Number(row.non_coaching_weighted_hours ?? 0),
      non_coaching_variable_pay: Number(row.non_coaching_variable_pay ?? 0),
      task_compensation: Number(row.task_compensation ?? 0),
      minimum_task_compensation: Number(row.minimum_task_compensation ?? row.task_compensation ?? 0),
      dynamic_task_supplement: Number(row.dynamic_task_supplement ?? 0),
      dynamic_weight_share_percent: Number(row.dynamic_weight_share_percent ?? 0),
      guaranteed_compensation: Number(row.guaranteed_compensation ?? 0),
      bonus_weight_share_percent: Number(row.bonus_weight_share_percent ?? 0),
      performance_bonus: Number(row.performance_bonus ?? 0),
      salary_before_adjustments: salaryBeforeAdjustments,
      manual_bonus: manualBonus,
      manual_deduction: manualDeduction,
      net_manual_adjustment: Number(row.net_manual_adjustment ?? 0),
      calculated_salary: calculatedSalary,
      adjustment_breakdown: adjustmentBreakdown,
      task_rate_breakdown: Array.isArray(row.task_rate_breakdown) ? row.task_rate_breakdown : [],
      updated_at: String(row.updated_at),
    }
  })

  const approvalVersions = ((approvalVersionsResult.data ?? []) as any[]).map(
    (row) => ({
      id: String(row.id),
      snapshot_id: String(row.snapshot_id),
      month_start: String(row.month_start),
      version_no: Number(row.version_no ?? 0),
      approved_at: String(row.approved_at),
      approved_by: row.approved_by ? String(row.approved_by) : null,
      approved_by_name_snapshot: String(row.approved_by_name_snapshot ?? 'Super Admin'),
      approval_note: row.approval_note ? String(row.approval_note) : null,
      calculated_payroll_total: Number(row.calculated_payroll_total ?? 0),
      staff_count: Number(row.staff_count ?? 0),
    })
  )

  const reopenEvents = ((reopenEventsResult.data ?? []) as any[]).map((row) => ({
    id: String(row.id),
    snapshot_id: String(row.snapshot_id),
    approval_version_id: String(row.approval_version_id),
    month_start: String(row.month_start),
    reopened_at: String(row.reopened_at),
    reopened_by: row.reopened_by ? String(row.reopened_by) : null,
    reopened_by_name_snapshot: String(row.reopened_by_name_snapshot ?? 'Super Admin'),
    reason: String(row.reason ?? ''),
  }))

  const namedAdminDefaults: Record<string,number> = {
    '47962c81-d283-4724-b409-3ecdc54fa506': 40000,
    'd55001d9-b39a-447f-8c8f-f956c9d9149b': 40000,
    'f7615fbb-d77a-4655-ab2a-0dd564ba1a0a': 40000,
  }
  const staffById = new Map((staffResult.data ?? []).map((p:any) => [String(p.user_id), p]))
  const adminCapStaff = (payrollRolesResult.data ?? [])
    .filter((p:any) => ['admin','reception','super_admin'].includes(String(p.primary_role)))
    .map((p:any) => {
      const staff: any = staffById.get(String(p.staff_user_id))
      if (!staff) return null
      const id = String(p.staff_user_id)
      return {
        id,
        name: [staff.first_name,staff.last_name].filter(Boolean).join(' ').trim() || staff.email || id,
        defaultCap: namedAdminDefaults[id] ?? 20000,
      }
    })
    .filter((p:any): p is {id:string,name:string,defaultCap:number} => Boolean(p))
    .sort((a:any,b:any) => a.name.localeCompare(b.name))

  const useLegacyApprovedView =
    snapshot?.status === 'approved' && snapshot?.rate_model !== 'hybrid_payroll'

  return (
    <main className="mx-auto max-w-6xl space-y-5 p-4 sm:p-6">
      <section className="rounded-3xl border border-black/10 bg-gradient-to-br from-white to-black/[0.02] p-5 sm:p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="max-w-3xl">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full bg-black px-3 py-1 text-xs font-semibold text-white">
                Hybrid Official Engine 1C
              </span>
              <span
                className={
                  'rounded-full px-3 py-1 text-xs font-semibold ' +
                  (canWrite
                    ? 'bg-emerald-50 text-emerald-800'
                    : 'bg-sky-50 text-sky-800')
                }
              >
                {canWrite ? 'Super Admin Â· official draft' : 'Admin Â· read-only'}
              </span>
            </div>

            <h1 className="mt-3 text-2xl font-bold sm:text-3xl">
              Staff Payroll Â· Official Hybrid Calculation
            </h1>
            <p className="mt-2 text-sm text-[hsl(var(--muted))] sm:text-base">
              Guaranteed coaching compensation plus weighted non-coaching work, calculated from ATOM&apos;s monthly operating result.
            </p>
            <p className="mt-2 text-xs text-[hsl(var(--muted))]">
              Approved legacy payroll history remains available unchanged. Hybrid drafts can now be created, recalculated, verified, approved and locked.
            </p>
          </div>
        </div>
      </section>

      <section className="rounded-2xl border border-black/10 bg-white p-4">
        <form method="get" className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <label className="text-sm font-medium">
            Payroll month
            <input
              type="month"
              name="month"
              min="2026-08"
              max={previousCairoMonth()}
              defaultValue={selectedMonth}
              className="mt-1 w-full rounded-xl border border-black/10 bg-white px-3 py-2 text-sm sm:w-[220px]"
            />
          </label>
          <button type="submit" className="rounded-xl bg-black px-4 py-2 text-sm font-semibold text-white">
            Load month
          </button>
        </form>
        <div className="mt-2 text-xs text-[hsl(var(--muted))]">
          Reliable Staff Payroll financial baseline starts in August 2026. Only completed months can be calculated.
        </div>
      </section>

      {migrationMissing ? (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">
          <div className="font-semibold">Database update required</div>
          <div className="mt-1 text-xs">
            Deploy Hybrid Official Engine 1A database changes, then refresh this page.
          </div>
        </div>
      ) : null}

      {!migrationMissing && (loadError || calculationError) ? (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
          Payroll calculation load warning: {loadError || calculationError}
        </div>
      ) : null}

      {!migrationMissing ? (
        useLegacyApprovedView ? (
          <StaffPayrollCalculationManager
            monthStart={monthStart}
            staffProfiles={staffProfiles}
            compensationProfiles={compensationProfiles}
            snapshot={snapshot}
            calculations={calculations}
            approvalVersions={approvalVersions}
            reopenEvents={reopenEvents}
            canWrite={canWrite}
            initialVariablePayrollPercent={initialVariablePayrollPercent}
            initialSafetyReservePercent={initialSafetyReservePercent}
            scenarioPrefill={scenarioPrefill}
          />
        ) : (
          <StaffPayrollHybridOfficialManager
            monthStart={monthStart}
            snapshot={snapshot}
            calculations={calculations}
            adminCapStaff={adminCapStaff}
            canWrite={canWrite}
          />
        )
      ) : null}
    </main>
  )
}

