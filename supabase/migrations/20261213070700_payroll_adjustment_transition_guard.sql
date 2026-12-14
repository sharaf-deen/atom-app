-- Prevent silent rewriting of reviewed amounts and preserve applied history.
create function public.guard_payroll_adjustment_transition()
returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if TG_OP='DELETE' then raise exception 'FINANCIAL_ADJUSTMENT_DELETE_FORBIDDEN'; end if;
 if TG_OP='INSERT' then
 if NEW.status<>'pending' or not exists(select 1 from public.profiles where user_id=NEW.created_by and role='super_admin') then raise exception 'INVALID_FINANCIAL_ADJUSTMENT_CREATION'; end if;
 else
 if OLD.status in ('applied','cancelled') then raise exception 'FINANCIAL_ADJUSTMENT_IMMUTABLE'; end if;
 if (to_jsonb(NEW)-array['status','reviewed_at','reviewed_by','applied_at','approval_version_id','cancelled_at','cancelled_by','cancellation_reason','adjustment_amount']) is distinct from (to_jsonb(OLD)-array['status','reviewed_at','reviewed_by','applied_at','approval_version_id','cancelled_at','cancelled_by','cancellation_reason','adjustment_amount']) then raise exception 'FINANCIAL_ADJUSTMENT_SOURCE_IMMUTABLE'; end if;
 if not ((OLD.status='pending' and NEW.status in ('approved','cancelled')) or (OLD.status='approved' and NEW.status in ('applied','cancelled'))) then raise exception 'INVALID_FINANCIAL_ADJUSTMENT_TRANSITION'; end if;
 if NEW.status='approved' and not exists(select 1 from public.profiles where user_id=NEW.reviewed_by and role='super_admin') then raise exception 'FORBIDDEN'; end if;
 if NEW.status='cancelled' and not exists(select 1 from public.profiles where user_id=NEW.cancelled_by and role='super_admin') then raise exception 'FORBIDDEN'; end if;
 if NEW.status='applied' and not exists(select 1 from public.staff_payroll_approval_versions where id=NEW.approval_version_id and month_start=NEW.target_month) then raise exception 'INVALID_APPROVAL_VERSION'; end if;
 end if;
 return NEW;
end $$;
revoke all on function public.guard_payroll_adjustment_transition() from public,anon,authenticated,service_role;
create trigger trg_payroll_adjustment_transition before insert or update or delete on public.payroll_closed_month_adjustments for each row execute function public.guard_payroll_adjustment_transition();
