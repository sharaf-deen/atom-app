-- Nullable for compatibility with historical approved snapshots.
alter table public.staff_payroll_monthly_snapshots
 add column financial_carry_forward_amount numeric(15,2),
 add column financial_carry_forward_hash text,
 add column financial_carry_forward_entries jsonb,
 add constraint payroll_carry_forward_snapshot_complete check (
 (financial_carry_forward_amount is null and financial_carry_forward_hash is null and financial_carry_forward_entries is null)
 or (financial_carry_forward_amount is not null and financial_carry_forward_hash is not null and financial_carry_forward_entries is not null and jsonb_typeof(financial_carry_forward_entries)='array')
 );
