-- Enforce carry-forward consistency at the actual snapshot lock, including legacy approval paths.
create function public.guard_payroll_carry_forward_lock()
returns trigger language plpgsql security invoker set search_path='' as $$
declare entries jsonb; total numeric; version_id uuid;
begin
 if OLD.status='approved' and NEW.status<>'approved' and exists(select 1 from public.payroll_closed_month_adjustments where target_month=OLD.month_start and status='applied') then
 raise exception 'CARRY_FORWARD_REOPEN_REQUIRES_RECONCILIATION';
 end if;
 if NEW.status='approved' and OLD.status<>'approved' then
 lock table public.payroll_closed_month_adjustments in share row exclusive mode;
 if exists(select 1 from public.payroll_closed_month_adjustments where target_month=NEW.month_start and status='pending') then raise exception 'FINANCIAL_ADJUSTMENTS_PENDING'; end if;
 select coalesce(jsonb_agg(jsonb_build_object('id',id,'original_month',original_month,'target_month',target_month,'cents',adjustment_amount*100) order by id),'[]'::jsonb),coalesce(sum(adjustment_amount),0)
 into entries,total from public.payroll_closed_month_adjustments where target_month=NEW.month_start and status='approved';
 if NEW.financial_carry_forward_entries is null then
 if entries<>'[]'::jsonb then raise exception 'FINANCIAL_ADJUSTMENTS_RECALC_REQUIRED'; end if;
 else
 if NEW.financial_carry_forward_entries is distinct from entries or NEW.financial_carry_forward_amount is distinct from total then raise exception 'FINANCIAL_ADJUSTMENTS_RECALC_REQUIRED'; end if;
 if NEW.operating_result_before_payroll is distinct from NEW.net_membership_revenue-NEW.eligible_operating_expenses+total then raise exception 'FINANCIAL_ADJUSTMENTS_RESULT_MISMATCH'; end if;
 end if;
 if entries<>'[]'::jsonb then
 select id into strict version_id from public.staff_payroll_approval_versions where snapshot_id=NEW.id and version_no=NEW.approval_version_no;
 update public.payroll_closed_month_adjustments set status='applied',applied_at=NEW.approved_at,approval_version_id=version_id where target_month=NEW.month_start and status='approved';
 end if;
 end if;
 return NEW;
end $$;
revoke all on function public.guard_payroll_carry_forward_lock() from public,anon,authenticated,service_role;
create trigger trg_payroll_carry_forward_lock before update of status on public.staff_payroll_monthly_snapshots for each row execute function public.guard_payroll_carry_forward_lock();
