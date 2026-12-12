-- Persist the Super Admin's month-specific individual salary ceilings alongside
-- the official hybrid payroll snapshot. Only the server-side service role writes it.
alter table public.staff_payroll_monthly_snapshots
  add column if not exists admin_salary_caps jsonb;

comment on column public.staff_payroll_monthly_snapshots.admin_salary_caps is
  'Owner-selected monthly total NET caps for each admin/reception staff_user_id, keyed by UUID. Persisted in snapshot and its integrity hash. Head Coach fixed 100k entitlement including advance is separate.';

-- Keep historical approved/draft snapshots unchanged (NULL), so their
-- existing stored hashes are not invalidated by a new default value.
