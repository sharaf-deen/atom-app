-- Read-only candidate discovery. A candidate is not an approved adjustment.
create view public.payroll_late_entry_candidates with (security_invoker=true) as
with entries as (
 select 'expense'::text as source_kind,id::text as source_id,date as operation_date,created_at as recorded_at,amount,coalesce(category_key,'') not in ('coaches','reception','assistants','bonuses') as potentially_eligible from public.expenses
 union all
 select 'membership_payment',id::text,(paid_at at time zone 'Africa/Cairo')::date,created_at,amount,true from public.subscription_payments
 union all
 select 'membership_refund',id::text,(paid_at at time zone 'Africa/Cairo')::date,greatest(created_at,updated_at),amount,true from public.membership_refunds where status='paid'
)
select e.*,s.month_start as original_month,s.id as original_snapshot_id,s.approval_version_no,s.approved_at,
 case when e.source_kind='membership_refund' then 'review_paid_or_updated_after_lock' else 'recorded_after_lock' end as detection_reason
from entries e join public.staff_payroll_monthly_snapshots s
 on e.operation_date>=s.month_start and e.operation_date<(s.month_start+interval '1 month')::date
where s.approved_at is not null and e.recorded_at>s.approved_at and e.amount>0;
revoke all on public.payroll_late_entry_candidates from public,anon,authenticated,service_role;
comment on view public.payroll_late_entry_candidates is 'Review candidates only; not proof of omitted amounts. No automatic adjustments. Restricted until authorized review RPC is implemented.';
