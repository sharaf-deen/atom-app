-- Foundation only: no automatic carry-forward or historical payroll mutation.
create table public.payroll_closed_month_adjustments (
 id uuid primary key default gen_random_uuid(),
 source_kind text not null check (source_kind in ('expense','membership_payment','membership_refund')),
 source_id text not null check (length(trim(source_id)) > 0),
 source_revision text not null check (length(trim(source_revision)) > 0),
 original_month date not null check (extract(day from original_month)=1),
 target_month date not null check (extract(day from target_month)=1 and target_month>original_month),
 original_amount numeric(14,2) not null check (original_amount>=0),
 corrected_amount numeric(14,2) not null check (corrected_amount>=0),
 adjustment_amount numeric(15,2) generated always as (case when source_kind='membership_payment' then corrected_amount-original_amount else original_amount-corrected_amount end) stored,
 reason text not null check (length(trim(reason))>0),
 status text not null default 'pending' check (status in ('pending','approved','applied','cancelled')),
 created_at timestamptz not null default now(),
 created_by uuid not null,
 reviewed_at timestamptz,
 reviewed_by uuid,
 applied_at timestamptz,
 approval_version_id uuid,
 cancelled_at timestamptz,
 cancelled_by uuid,
 cancellation_reason text,
 check (original_amount<>corrected_amount),
 check ((reviewed_at is null)=(reviewed_by is null)),
 check ((applied_at is null)=(approval_version_id is null)),
 check (status not in ('approved','applied') or reviewed_at is not null),
 check ((status='applied')=(applied_at is not null)),
 check ((status='cancelled')=(cancelled_at is not null and cancelled_by is not null and nullif(trim(cancellation_reason),'') is not null)),
 unique(source_kind,source_id,source_revision)
);
alter table public.payroll_closed_month_adjustments enable row level security;
revoke all on public.payroll_closed_month_adjustments from public, anon, authenticated, service_role;
-- Intentionally inaccessible through the API until reviewed transactional RPCs are added.
create index payroll_closed_month_adjustments_target_idx on public.payroll_closed_month_adjustments(target_month,status);
comment on table public.payroll_closed_month_adjustments is 'Payroll-only signed deltas; foundation migration. No automatic financial or payroll effects.';
