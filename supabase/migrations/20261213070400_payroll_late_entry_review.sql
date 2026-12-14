-- Review of late-entry candidates only. Historical corrections require separate reconciliation.
create unique index payroll_adjustment_one_initial_review
on public.payroll_closed_month_adjustments(source_kind,source_id,original_month)
where status <> 'cancelled';
create function public.review_payroll_late_entry(p_kind text,p_source text,p_month date,p_target date,p_amount numeric,p_reason text,p_actor uuid)
returns uuid language plpgsql security invoker set search_path='' as $$
declare c record; result uuid;
begin
 if p_actor is null or p_reason is null or length(trim(p_reason)) not between 20 and 1500 then raise exception 'INVALID_REVIEW'; end if;
 if p_target is null or extract(day from p_target)<>1 or p_target<=p_month then raise exception 'INVALID_TARGET'; end if;
 if not exists(select 1 from public.profiles where user_id=p_actor and role='super_admin') then raise exception 'FORBIDDEN'; end if;
 lock table public.payroll_closed_month_adjustments in share row exclusive mode;
 perform pg_advisory_xact_lock(hashtextextended('payroll-review:'||p_kind||':'||p_source,0));
 select * into strict c from public.payroll_late_entry_candidates where source_kind=p_kind and source_id=p_source and original_month=p_month;
 if not c.potentially_eligible or c.amount is distinct from p_amount or p_amount<=0 then raise exception 'STALE_OR_INELIGIBLE_SOURCE'; end if;
 if exists(select 1 from public.staff_payroll_monthly_snapshots where month_start=p_target and approved_at is not null) then raise exception 'TARGET_LOCKED'; end if;
 insert into public.payroll_closed_month_adjustments(source_kind,source_id,source_revision,original_month,target_month,original_amount,corrected_amount,reason,created_by)
 values(p_kind,p_source,'initial:'||gen_random_uuid()::text,p_month,p_target,0,p_amount,trim(p_reason),p_actor) returning id into result;
 return result;
end $$;
create function public.decide_payroll_late_entry(p_id uuid,p_decision text,p_reason text,p_actor uuid)
returns void language plpgsql security invoker set search_path='' as $$
declare a public.payroll_closed_month_adjustments%rowtype;
begin
 if p_actor is null then raise exception 'INVALID_ACTOR'; end if;
 if not exists(select 1 from public.profiles where user_id=p_actor and role='super_admin') then raise exception 'FORBIDDEN'; end if;
 lock table public.payroll_closed_month_adjustments in share row exclusive mode;
 select * into strict a from public.payroll_closed_month_adjustments where id=p_id for update;
 if p_decision='approve' and a.status='pending' then
 if not exists(select 1 from public.payroll_late_entry_candidates c where c.source_kind=a.source_kind and c.source_id=a.source_id and c.original_month=a.original_month and c.potentially_eligible and c.amount=a.corrected_amount) then raise exception 'STALE_SOURCE'; end if;
 if exists(select 1 from public.staff_payroll_monthly_snapshots where month_start=a.target_month and approved_at is not null) then raise exception 'TARGET_LOCKED'; end if;
 update public.payroll_closed_month_adjustments set status='approved',reviewed_at=now(),reviewed_by=p_actor where id=p_id;
 elsif p_decision='cancel' and a.status in ('pending','approved') and length(trim(p_reason)) between 20 and 1500 then
 update public.payroll_closed_month_adjustments set status='cancelled',cancelled_at=now(),cancelled_by=p_actor,cancellation_reason=trim(p_reason) where id=p_id;
 else raise exception 'INVALID_TRANSITION'; end if;
end $$;
revoke all on function public.review_payroll_late_entry(text,text,date,date,numeric,text,uuid),public.decide_payroll_late_entry(uuid,text,text,uuid) from public,anon,authenticated;
grant execute on function public.review_payroll_late_entry(text,text,date,date,numeric,text,uuid),public.decide_payroll_late_entry(uuid,text,text,uuid) to service_role;
grant insert,update on public.payroll_closed_month_adjustments to service_role;
