-- Store local wall time in Cairo alongside the existing calendar date.
alter table public.visitor_followup_events
 add column next_local timestamp,
 add column confirmed_body text check (confirmed_body is null or (channel='whatsapp' and length(confirmed_body) between 1 and 4000));

create or replace view public.visitor_followup_queue with (security_invoker=true) as
select v.id,v.first_name,v.last_name,v.phone,v.email,v.source_key,v.status,v.trial_date,
  v.trial_attended_at,v.free_trial_used,v.follow_up_due_at,v.follow_up_sent_at,v.notes,
  v.linked_member_id,v.family_intake_id,v.family_converted_at,v.updated_at,
  f.guardian_phone,f.guardian_email,f.guardian_first_name,
  p.member_id as linked_code,p.first_name as linked_first,p.last_name as linked_last,
  exists(select 1 from public.subscriptions s where s.member_id=v.linked_member_id) as has_subscription,
  ev.id as revision, ev.outcome, ev.assigned_to, ev.next_date, ev.note as latest_note,
  ev.created_at as last_event_at, ev.next_local
from public.visitor_trials v
left join public.family_intakes f on f.id=v.family_intake_id
left join public.profiles p on p.user_id=v.linked_member_id
left join lateral (
  select * from public.visitor_followup_events e where e.visitor_id=v.id
  order by e.created_at desc,e.id desc limit 1
) ev on true;
revoke all on public.visitor_followup_queue from public,anon,authenticated;
grant select on public.visitor_followup_queue to service_role;

create or replace function public.record_visitor_followup_v2(
  v_id uuid, actor uuid, previous uuid, seen_at timestamptz, owner_id uuid,
  result_code text, via text, message text, reminder_local timestamp, confirmed_body text
) returns void language plpgsql security invoker set search_path = public, pg_temp as $$
declare
  trial public.visitor_trials%rowtype;
  last_id uuid;
  reminder date := reminder_local::date;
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
  if reminder_local < date_trunc('minute',now() at time zone 'Africa/Cairo') and not exists(
    select 1 from public.visitor_followup_events e where e.id=last_id and e.visitor_id=v_id
      and coalesce(e.next_local,e.next_date+time '12:00')=reminder_local and via='note'
  ) then raise exception 'Invalid date'; end if;
  if confirmed_body is not null and (via<>'whatsapp' or length(btrim(confirmed_body)) not between 1 and 4000
    or result_code not in ('awaiting_reply','contacted') or exists(
      select from public.visitor_followup_events e where e.id=last_id and e.outcome='not_interested'
    )) then raise exception 'Invalid confirmation'; end if;
  if result_code='not_interested' then
    reminder := null; reminder_local := null;
    if btrim(coalesce(message,''))='' then raise exception 'Reason required'; end if;
  end if;
  insert into public.visitor_followup_events(visitor_id,actor_id,assigned_to,outcome,channel,note,next_date,next_local,confirmed_body)
    values(v_id,actor,owner_id,result_code,via,btrim(coalesce(message,'')),reminder,reminder_local,confirmed_body);
  -- Notes and assignments are not contact attempts. Preserve the attendance lifecycle.
  if via <> 'note' then
    update public.visitor_trials set follow_up_sent_at=now(),updated_by=actor,
      status=case when status='attended' then 'followed_up' else status end
      where id=v_id;
  end if;
end $$;
revoke all on function public.record_visitor_followup_v2(uuid,uuid,uuid,timestamptz,uuid,text,text,text,timestamp,text) from public,anon,authenticated;
grant execute on function public.record_visitor_followup_v2(uuid,uuid,uuid,timestamptz,uuid,text,text,text,timestamp,text) to service_role;
