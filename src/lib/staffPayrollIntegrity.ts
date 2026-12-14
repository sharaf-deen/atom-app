import { createHash } from 'crypto'

function normalizeNumber(value: unknown) {
  if (value === null || value === undefined || value === '') return null
  const numberValue = Number(value)
  if (!Number.isFinite(numberValue)) return String(value)
  return Math.round((numberValue + Number.EPSILON) * 10000) / 10000
}

function sortByKey<T extends Record<string, any>>(rows: T[], keyBuilder: (row: T) => string) {
  return [...rows].sort((a, b) => keyBuilder(a).localeCompare(keyBuilder(b)))
}

export function stableHash(value: unknown) {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex')
}

export function buildPayrollSourceHashes(input: {
  payments: any[]
  refunds: any[]
  expenses: any[]
  logs: any[]
  compensationProfiles: any[]
  staffProfiles: any[]
  adjustments?: any[]
  taskMinimumRates?: any[]
  expenseBasisExclusions?: any[]
  ownerCoachingTotals?: any[]
}) {
  const payments = sortByKey(input.payments, (row) => String(row.id ?? '')).map((row) => ({
    id: String(row.id ?? ''),
    amount: normalizeNumber(row.amount),
  }))

  const refunds = sortByKey(input.refunds, (row) => String(row.id ?? '')).map((row) => ({
    id: String(row.id ?? ''),
    amount: normalizeNumber(row.amount),
  }))

  const expenses = sortByKey(input.expenses, (row) => String(row.id ?? '')).map((row) => ({
    id: String(row.id ?? ''),
    date: String(row.date ?? ''),
    category_key: String(row.category_key ?? ''),
    amount: normalizeNumber(row.amount),
  }))

  // Expense-basis adjustments participate in the same financial source hash as payments,
  // refunds and expenses. Updating an exclusion invalidates an old payroll draft.
  const expenseBasisExclusions = sortByKey(input.expenseBasisExclusions ?? [],
    (row) => String(row.expense_id ?? '')).map((row) => ({
    month_start: String(row.month_start ?? ''),
    expense_id: String(row.expense_id ?? ''),
    excluded_amount: normalizeNumber(row.excluded_amount),
    reason: String(row.reason ?? ''),
    updated_at: row.updated_at == null ? null : String(row.updated_at),
  }))

  const logs = sortByKey(input.logs, (row) => String(row.id ?? '')).map((row) => ({
    id: String(row.id ?? ''),
    staff_user_id: String(row.staff_user_id ?? ''),
    task_id: String(row.task_id ?? ''),
    work_quantity: normalizeNumber(row.work_quantity),
    actual_hours: normalizeNumber(row.actual_hours),
    weighted_hours: normalizeNumber(row.weighted_hours),
    note: row.note == null ? null : String(row.note),
    task_name_snapshot: String(row.task_name_snapshot ?? ''),
    area_name_snapshot: String(row.area_name_snapshot ?? ''),
    unit_snapshot: String(row.unit_snapshot ?? ''),
    importance_level_snapshot: String(row.importance_level_snapshot ?? ''),
    importance_multiplier_snapshot: normalizeNumber(row.importance_multiplier_snapshot),
    updated_at: row.updated_at == null ? null : String(row.updated_at),
  }))

  const compensation = sortByKey(
    input.compensationProfiles,
    (row) => `${String(row.staff_user_id ?? '')}:${String(row.effective_from ?? '')}`
  ).map((row) => ({
    id: String(row.id ?? ''),
    staff_user_id: String(row.staff_user_id ?? ''),
    effective_from: String(row.effective_from ?? ''),
    effective_until: row.effective_until == null ? null : String(row.effective_until),
    fixed_monthly_base: normalizeNumber(row.fixed_monthly_base),
    weighted_hour_rate: normalizeNumber(row.weighted_hour_rate),
    bonus_eligible: Boolean(row.bonus_eligible),
    updated_at: row.updated_at == null ? null : String(row.updated_at),
    task_rates: sortByKey(
      Array.isArray(row.staff_compensation_task_rates)
        ? row.staff_compensation_task_rates
        : [],
      (taskRate) => String(taskRate.task_id ?? '')
    ).map((taskRate) => ({
      id: String(taskRate.id ?? ''),
      task_id: String(taskRate.task_id ?? ''),
      weighted_hour_rate: normalizeNumber(taskRate.weighted_hour_rate),
      updated_at: taskRate.updated_at == null ? null : String(taskRate.updated_at),
    })),
  }))

  const staff = sortByKey(input.staffProfiles, (row) => String(row.user_id ?? '')).map((row) => ({
    user_id: String(row.user_id ?? ''),
    email: row.email == null ? null : String(row.email),
    first_name: row.first_name == null ? null : String(row.first_name),
    last_name: row.last_name == null ? null : String(row.last_name),
    role: row.role == null ? null : String(row.role),
  }))

  const adjustments = sortByKey(
    input.adjustments ?? [],
    (row) => String(row.id ?? '')
  ).map((row) => ({
    id: String(row.id ?? ''),
    month_start: String(row.month_start ?? ''),
    staff_user_id: String(row.staff_user_id ?? ''),
    adjustment_type: String(row.adjustment_type ?? ''),
    amount: normalizeNumber(row.amount),
    reason: String(row.reason ?? ''),
    status: String(row.status ?? ''),
    created_at: row.created_at == null ? null : String(row.created_at),
    voided_at: row.voided_at == null ? null : String(row.voided_at),
    void_reason: row.void_reason == null ? null : String(row.void_reason),
  }))

  const taskMinimumRates = sortByKey(
    input.taskMinimumRates ?? [],
    (row) => `${String(row.task_id ?? '')}:${String(row.effective_from ?? '')}`
  ).map((row) => ({
    id: String(row.id ?? ''),
    task_id: String(row.task_id ?? ''),
    effective_from: String(row.effective_from ?? ''),
    effective_until: row.effective_until == null ? null : String(row.effective_until),
    minimum_hourly_rate: normalizeNumber(row.minimum_hourly_rate),
    updated_at: row.updated_at == null ? null : String(row.updated_at),
  }))

  return {
    financial_source_hash: stableHash({ payments, refunds, expenses, expenseBasisExclusions }),
    task_source_hash: input.ownerCoachingTotals?.length ? stableHash({ logs, ownerCoachingTotals: sortByKey(input.ownerCoachingTotals, row => String(row.staff_user_id)) }) : stableHash(logs),
    compensation_source_hash: stableHash({ compensation, adjustments, task_minimum_rates: taskMinimumRates }),
    staff_source_hash: stableHash(staff),
  }
}

const SNAPSHOT_CORE_KEYS = [
  'month_start',
  'eligible_revenue_scope',
  'rate_model',
  'bonus_pool_percent',
  'safety_reserve_percent',
  'safety_reserve_amount',
  'membership_revenue',
  'membership_payment_count',
  'paid_membership_refunds',
  'paid_membership_refund_count',
  'net_membership_revenue',
  'eligible_operating_expenses',
  'eligible_expense_count',
  'excluded_payroll_expenses',
  'excluded_payroll_expense_count',
  'operating_result_before_payroll',
  'guaranteed_payroll',
  'minimum_task_payroll',
  'available_result_after_guaranteed_payroll',
  'performance_bonus_pool',
  'dynamic_task_supplement_pool',
  'salary_before_adjustments_total',
  'manual_bonus_total',
  'manual_deduction_total',
  'net_manual_adjustment_total',
  'calculated_payroll_total',
  'staff_count',
  'missing_hours_task_count',
  'unconfigured_staff_count',
] as const

export function buildPayrollSnapshotHash(snapshot: Record<string, any>) {
  const core: Record<string, any> = {}
  for (const key of SNAPSHOT_CORE_KEYS) {
    const value = snapshot[key]
    core[key] = typeof value === 'number' ? normalizeNumber(value) : value ?? null
  }

  if (snapshot.rate_model === 'variable_payroll_pool') {
    for (const key of [
      'variable_payroll_percent',
      'fixed_base_payroll',
      'variable_payroll_pool',
      'variable_pool_weighted_hours',
      'variable_weighted_hour_value',
    ] as const) {
      core[key] = normalizeNumber(snapshot[key])
    }
  }

  // New drafts bind owner-chosen per-employee caps to the approval hash.
  // Legacy snapshots (NULL/undefined) retain their historical hashes.
  if (snapshot.admin_salary_caps != null) {
    const caps = snapshot.admin_salary_caps
    core.admin_salary_caps = Object.fromEntries(
      Object.entries(caps as Record<string, unknown>)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([id, value]) => [id, normalizeNumber(value)])
    )
  }

  if (snapshot.rate_model === 'hybrid_payroll') {
    for (const key of [
      'variable_payroll_percent',
      'fixed_base_payroll',
      'variable_payroll_pool',
      'variable_pool_weighted_hours',
      'variable_weighted_hour_value',
      'coach_session_rate',
      'head_coach_session_rate',
      'coach_session_count',
      'head_coach_session_count',
      'guaranteed_coaching_payroll',
    ] as const) {
      core[key] = normalizeNumber(snapshot[key])
    }
  }

  if (snapshot.financial_carry_forward_hash != null) {
    core.financial_carry_forward_hash = String(snapshot.financial_carry_forward_hash)
    core.financial_carry_forward_amount = normalizeNumber(snapshot.financial_carry_forward_amount)
    core.financial_carry_forward_entries = snapshot.financial_carry_forward_entries
  }
  return stableHash(core)
}

export function buildPayrollCalculationsHash(rows: any[]) {
  const normalized = sortByKey(rows, (row) => String(row.staff_user_id ?? '')).map((row) => ({
    staff_user_id: String(row.staff_user_id ?? ''),
    staff_name_snapshot: String(row.staff_name_snapshot ?? ''),
    staff_role_snapshot: row.staff_role_snapshot == null ? null : String(row.staff_role_snapshot),
    compensation_configured: Boolean(row.compensation_configured),
    compensation_rate_period_id:
      row.compensation_rate_period_id == null
        ? null
        : String(row.compensation_rate_period_id),
    compensation_effective_from:
      row.compensation_effective_from == null
        ? null
        : String(row.compensation_effective_from),
    compensation_effective_until:
      row.compensation_effective_until == null
        ? null
        : String(row.compensation_effective_until),
    fixed_monthly_base: normalizeNumber(row.fixed_monthly_base),
    weighted_hour_rate: normalizeNumber(row.weighted_hour_rate),
    bonus_eligible: Boolean(row.bonus_eligible),
    active_task_count: Number(row.active_task_count ?? 0),
    missing_hours_task_count: Number(row.missing_hours_task_count ?? 0),
    actual_hours: normalizeNumber(row.actual_hours),
    weighted_hours: normalizeNumber(row.weighted_hours),
    coaching_sessions: normalizeNumber(row.coaching_sessions),
    coaching_session_rate: normalizeNumber(row.coaching_session_rate),
    coaching_guarantee: normalizeNumber(row.coaching_guarantee),
    non_coaching_weighted_hours: normalizeNumber(row.non_coaching_weighted_hours),
    non_coaching_variable_pay: normalizeNumber(row.non_coaching_variable_pay),
    task_compensation: normalizeNumber(row.task_compensation),
    minimum_task_compensation: normalizeNumber(row.minimum_task_compensation),
    dynamic_task_supplement: normalizeNumber(row.dynamic_task_supplement),
    dynamic_weight_share_percent: normalizeNumber(row.dynamic_weight_share_percent),
    guaranteed_compensation: normalizeNumber(row.guaranteed_compensation),
    bonus_weight_share_percent: normalizeNumber(row.bonus_weight_share_percent),
    performance_bonus: normalizeNumber(row.performance_bonus),
    salary_before_adjustments: normalizeNumber(row.salary_before_adjustments),
    manual_bonus: normalizeNumber(row.manual_bonus),
    manual_deduction: normalizeNumber(row.manual_deduction),
    net_manual_adjustment: normalizeNumber(row.net_manual_adjustment),
    calculated_salary: normalizeNumber(row.calculated_salary),
    adjustment_breakdown: sortByKey(
      Array.isArray(row.adjustment_breakdown) ? row.adjustment_breakdown : [],
      (item) => String(item.adjustment_id ?? '')
    ).map((item) => ({
      adjustment_id: String(item.adjustment_id ?? ''),
      adjustment_type: String(item.adjustment_type ?? ''),
      amount: normalizeNumber(item.amount),
      reason: String(item.reason ?? ''),
      created_at: item.created_at == null ? null : String(item.created_at),
      created_by_name_snapshot: String(item.created_by_name_snapshot ?? ''),
    })),
    task_rate_breakdown: sortByKey(
      Array.isArray(row.task_rate_breakdown) ? row.task_rate_breakdown : [],
      (item) => String(item.task_log_id ?? item.task_id ?? '')
    ).map((item) => ({
      task_log_id: String(item.task_log_id ?? ''),
      task_id: String(item.task_id ?? ''),
      task_name: String(item.task_name ?? ''),
      work_quantity: normalizeNumber(item.work_quantity),
      is_coaching: Boolean(item.is_coaching),
      coaching_sessions: normalizeNumber(item.coaching_sessions),
      actual_hours: normalizeNumber(item.actual_hours),
      importance_multiplier: normalizeNumber(item.importance_multiplier),
      weighted_hours: normalizeNumber(item.weighted_hours),
      applied_rate: normalizeNumber(item.applied_rate),
      rate_source: String(item.rate_source ?? ''),
      task_minimum_rate_period_id: String(item.task_minimum_rate_period_id ?? ''),
      catalog_minimum_hourly_rate: normalizeNumber(item.catalog_minimum_hourly_rate),
      employee_floor_hourly_rate: normalizeNumber(item.employee_floor_hourly_rate),
      guaranteed_hourly_rate: normalizeNumber(item.guaranteed_hourly_rate),
      minimum_amount: normalizeNumber(item.minimum_amount),
      dynamic_supplement: normalizeNumber(item.dynamic_supplement),
      effective_hourly_rate: normalizeNumber(item.effective_hourly_rate),
      amount: normalizeNumber(item.amount),
    })),
  }))

  return stableHash(normalized)
}
