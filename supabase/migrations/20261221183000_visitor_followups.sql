-- A visitor can be a walk-in without a prospect or a member account.
create table public.visitor_followup_events (
  id uuid primary key default gen_random_uuid(),
  visitor_id uuid not null references public.visitor_trials(id) on delete cascade,
  actor_id uuid not null references public.profiles(user_id),
  assigned_to uuid references public.profiles(user_id) on delete set null,
  outcome text not null check (outcome in ('to_contact','contacted','awaiting_reply','interested','no_answer','not_interested')),
  channel text not null check (channel in ('note','whatsapp','call','email','in_person')),
  note text not null check (length(note) <= 1000),
  next_date date,
  created_at timestamptz not null default clock_timestamp()
);
create index visitor_followup_history on public.visitor_followup_events(visitor_id,created_at desc,id desc);
alter table public.visitor_followup_events enable row level security;
revoke all on public.visitor_followup_events from public, anon, authenticated;
grant select,insert on public.visitor_followup_events to service_role;

create view public.visitor_followup_queue with (security_invoker=true) as
select v.id,v.first_name,v.last_name,v.phone,v.email,v.source_key,v.status,v.trial_date,
  v.trial_attended_at,v.free_trial_used,v.follow_up_due_at,v.follow_up_sent_at,v.notes,
  v.linked_member_id,v.family_intake_id,v.family_converted_at,v.updated_at,
  f.guardian_phone,f.guardian_email,f.guardian_first_name,
  p.member_id as linked_code,p.first_name as linked_first,p.last_name as linked_last,
  exists(select 1 from public.subscriptions s where s.member_id=v.linked_member_id) as has_subscription,
  ev.id as revision, ev.outcome, ev.assigned_to, ev.next_date, ev.note as latest_note,
  ev.created_at as last_event_at
from public.visitor_trials v
left join public.family_intakes f on f.id=v.family_intake_id
left join public.profiles p on p.user_id=v.linked_member_id
left join lateral (
  select * from public.visitor_followup_events e where e.visitor_id=v.id
  order by e.created_at desc,e.id desc limit 1
) ev on true;
revoke all on public.visitor_followup_queue from public,anon,authenticated;
grant select on public.visitor_followup_queue to service_role;

create function public.record_visitor_followup(
  v_id uuid, actor uuid, previous uuid, seen_at timestamptz, owner_id uuid,
  result_code text, via text, message text, reminder date
) returns void language plpgsql security invoker set search_path = public, pg_temp as $$
declare
  trial public.visitor_trials%rowtype;
  last_id uuid;
begin
  if not exists(select from public.profiles where user_id=actor and archived_at is null
    and role in ('admin','super_admin','reception')) then raise exception 'Access denied'; end if;
  if owner_id is not null and not exists(select from public.profiles where user_id=owner_id
    and archived_at is null and role in ('admin','super_admin','reception')) then raise exception 'Invalid owner'; end if;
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
