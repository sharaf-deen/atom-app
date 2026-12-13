-- Capture financial facts only, never member details or free-text notes.
create schema if not exists payroll_financial_private;
revoke all on schema payroll_financial_private from public, anon, authenticated, service_role;
create table payroll_financial_private.source_changes (
 id bigint generated always as identity primary key,
 source_kind text not null check(source_kind in ('expense','membership_payment','membership_refund')),
 source_id uuid not null,
 operation text not null check(operation in ('INSERT','UPDATE','DELETE')),
 before_state jsonb,
 after_state jsonb,
 recorded_at timestamptz not null default clock_timestamp(),
 actor_id uuid,
 check ((operation='INSERT')=(before_state is null)),
 check ((operation='DELETE')=(after_state is null))
);
alter table payroll_financial_private.source_changes enable row level security;
revoke all on payroll_financial_private.source_changes from public, anon, authenticated, service_role;
create index source_changes_lookup on payroll_financial_private.source_changes(source_kind,source_id,id);
create function payroll_financial_private.financial_state(kind text, row_data jsonb)
returns jsonb language sql immutable security invoker set search_path='' as $$
 select case when row_data is null then null
 when kind='expense' then jsonb_build_object('amount',row_data->'amount','date',row_data->'date','category_key',row_data->'category_key')
 when kind='membership_payment' then jsonb_build_object('amount',row_data->'amount','paid_at',row_data->'paid_at')
 when kind='membership_refund' then jsonb_build_object('amount',row_data->'amount','paid_at',row_data->'paid_at','status',row_data->'status')
 end
$$;
revoke all on function payroll_financial_private.financial_state(text,jsonb) from public,anon,authenticated,service_role;
-- Trigger-only definer: permits append-only audit of writes by existing application roles.
-- No callable public RPC, no user-controlled SQL or identifiers.
create function payroll_financial_private.capture_source_change()
returns trigger language plpgsql security definer set search_path='' as $$
declare
 kind text;
 previous jsonb;
 current_state jsonb;
 source_uuid uuid;
begin
 if TG_TABLE_SCHEMA <> 'public' then raise exception 'Unexpected financial source'; end if;
 kind := case TG_TABLE_NAME when 'expenses' then 'expense' when 'subscription_payments' then 'membership_payment' when 'membership_refunds' then 'membership_refund' end;
 if kind is null then raise exception 'Unexpected financial source'; end if;
 if TG_OP <> 'INSERT' then
   previous := payroll_financial_private.financial_state(kind,to_jsonb(OLD));
   source_uuid := OLD.id;
 end if;
 if TG_OP <> 'DELETE' then
   current_state := payroll_financial_private.financial_state(kind,to_jsonb(NEW));
   source_uuid := NEW.id;
 end if;
 if TG_OP='UPDATE' and OLD.id is distinct from NEW.id then raise exception 'Financial source ID is immutable'; end if;
 if previous is distinct from current_state then
   insert into payroll_financial_private.source_changes(source_kind,source_id,operation,before_state,after_state,actor_id)
   values(kind,source_uuid,TG_OP,previous,current_state,auth.uid());
 end if;
 return null;
end
$$;
revoke all on function payroll_financial_private.capture_source_change() from public,anon,authenticated,service_role;
create trigger trg_payroll_financial_changes after insert or update or delete on public.expenses for each row execute function payroll_financial_private.capture_source_change();
create trigger trg_payroll_financial_changes after insert or update or delete on public.subscription_payments for each row execute function payroll_financial_private.capture_source_change();
create trigger trg_payroll_financial_changes after insert or update or delete on public.membership_refunds for each row execute function payroll_financial_private.capture_source_change();
comment on table payroll_financial_private.source_changes is 'Prospective financial change evidence only. Not a historical baseline or approved adjustment.';
