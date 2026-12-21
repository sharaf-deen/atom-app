-- Visitors represents on-site trials. Advance bookings stay in Prospects.
create or replace function public.visitor_on_arrival() returns trigger
language plpgsql security invoker set search_path=pg_catalog,pg_temp as $$
declare
  today date := (now() at time zone 'Africa/Cairo')::date;
begin
  if new.trial_date > today then raise exception 'FUTURE_TRIAL_USE_PROSPECTS'; end if;
  if new.status in ('booked','new') then new.status:='attended'; end if;
  new.free_trial_used:=true;
  if new.trial_date=today then
    new.trial_attended_at:=coalesce(new.trial_attended_at,now());
  end if;
  if new.status='attended' then
    new.follow_up_due_at:=coalesce(new.follow_up_due_at,
      ((new.trial_date+7)+time '12:00') at time zone 'Africa/Cairo');
  end if;
  return new;
end $$;
revoke all on function public.visitor_on_arrival() from public,anon,authenticated;
alter table public.visitor_trials alter column status set default 'attended';
create trigger visitor_on_arrival before insert on public.visitor_trials
for each row execute function public.visitor_on_arrival();

-- Preserve the installed conversion's matching, security checks and audit behavior.
do $$
declare
  fn text := pg_get_functiondef('public.prospect_convert_to_visitor(uuid,text,text,date,text,uuid)'::regprocedure);
begin
  if position('else ''trial_booked''' in fn)=0 then raise exception 'Review prospect conversion before updating'; end if;
  execute replace(replace(fn,'''booked''','''attended'''),'else ''trial_booked''','else ''trial_completed''');
end $$;
