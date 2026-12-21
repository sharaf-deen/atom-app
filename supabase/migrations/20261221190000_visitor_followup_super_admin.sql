-- Desk operations use checked server actions. Raw trials also contain private CRM fields.
create policy visitor_raw_super_admin on public.visitor_trials as restrictive
for all to authenticated
using (exists (select 1 from public.profiles p where p.user_id=auth.uid()
  and p.role='super_admin' and p.archived_at is null));

create view public.visitor_desk_queue with (security_invoker=true) as
select id,first_name,last_name,phone,email,source_key,
  case when status='followed_up' then 'attended' else status end as status,
  trial_date,trial_attended_at,free_trial_used,notes,linked_member_id,
  family_intake_id,family_converted_at,updated_at,guardian_phone,guardian_email,
  guardian_first_name,linked_code,linked_first,linked_last,has_subscription
from public.visitor_followup_queue;
revoke all on public.visitor_desk_queue from public,anon,authenticated;
grant select on public.visitor_desk_queue to service_role;

create or replace function public.record_visitor_followup(
  v_id uuid, actor uuid, previous uuid, seen_at timestamptz, owner_id uuid,
  result_code text, via text, message text, reminder date
) returns void language plpgsql security invoker set search_path = public, pg_temp as $$
declare
  trial public.visitor_trials%rowtype;
  last_id uuid;
begin
  if not exists(select from public.profiles where user_id=actor and archived_at is null
    and role='super_admin') then raise exception 'Access denied'; end if;
  if owner_id is not null and not exists(select from public.profiles where user_id=owner_id
    and archived_at is null and role='super_admin') then raise exception 'Invalid owner'; end if;
  select * into trial from public.visitor_trials where id=v_id for update;
  if not found or trial.status='closed' or trial.updated_at is distinct from seen_at or
    exists(select from public.subscriptions where member_id=trial.linked_member_id)
    then raise exception 'Visitor changed'; end if;
  select id into last_id from public.visitor_followup_events where visitor_id=v_id
    order by created_at desc,id desc limit 1;
  if last_id is distinct from previous then raise exception 'Visitor changed'; end if;
  if reminder < (now() at time zone 'Africa/Cairo')::date then raise exception 'Invalid date'; end if;
  if result_code='not_interested' then
    reminder := null;
    if btrim(coalesce(message,''))='' then raise exception 'Reason required'; end if;
  end if;
  insert into public.visitor_followup_events(visitor_id,actor_id,assigned_to,outcome,channel,note,next_date)
    values(v_id,actor,owner_id,result_code,via,btrim(coalesce(message,'')),reminder);
  -- Notes and assignments are not contact attempts. Preserve the attendance lifecycle.
  if via <> 'note' then
    update public.visitor_trials set follow_up_sent_at=now(),updated_by=actor,
      status=case when status='attended' then 'followed_up' else status end
      where id=v_id;
  end if;
end $$;
revoke all on function public.record_visitor_followup(uuid,uuid,uuid,timestamptz,uuid,text,text,text,date) from public,anon,authenticated;
grant execute on function public.record_visitor_followup(uuid,uuid,uuid,timestamptz,uuid,text,text,text,date) to service_role;
