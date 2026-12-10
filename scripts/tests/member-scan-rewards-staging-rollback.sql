-- Staging fixture only. Run after the migration. All changes are rolled back.
begin;
do $test$
declare
  s public.subscriptions%rowtype;
  actor uuid;
  today date := (now() at time zone 'Africa/Cairo')::date;
  response jsonb;
  reward uuid;
  step_number integer;
begin
  select user_id into strict actor from public.profiles where role='super_admin' limit 1;
  select sub.* into strict s from public.subscriptions sub join public.profiles p on p.user_id=sub.member_id
    where p.role='member' and sub.subscription_type='time' and sub.status='active' and sub.is_staff is not true
    and today between sub.start_date and sub.end_date and sub.frozen_until is null
    and not exists(select 1 from public.membership_refunds where subscription_id=sub.id and status not in ('rejected','cancelled'))
    limit 1;
  delete from public.attendance where member_id=s.member_id;
  for step_number in 1..2 loop
    insert into public.attendance(member_id,date,scanned_at,valid,status,from_sessions,subscription_id,scanned_by,source)
      select s.member_id,today-i, now()-i*interval '1 day',true,'ok',false,s.id,actor,'kiosk'
      from generate_series((step_number-1)*50+1,step_number*50-1) i;
    response := public.atom_scan_with_reward(s.member_id,actor,'reward-test');
    reward := (response->>'reward_id')::uuid;
    if reward is null or not exists(select 1 from public.member_scan_rewards where id=reward and grant_id is null
      and member_id=s.member_id and member_scan_rewards.milestone=step_number*50) then raise exception 'Missing milestone %: %',step_number,response; end if;
    if public.atom_scan_with_reward(s.member_id,actor,'reward-test') ? 'reward_id' then raise exception 'Duplicate announcement'; end if;
    if step_number=1 then
      if (select end_date from public.subscriptions where id=s.id) <> s.end_date then raise exception 'Automatic grant'; end if;
      begin
        perform public.atom_claim_scan_reward(reward,s.id,s.member_id);
        raise exception 'Unauthorized claim';
      exception when insufficient_privilege then null; end;
      perform public.atom_claim_scan_reward(reward,s.id,actor);
      perform public.atom_claim_scan_reward(reward,s.id,actor);
      if (select end_date from public.subscriptions where id=s.id) <> s.end_date+10 then raise exception 'Wrong extension'; end if;
      update public.attendance set date=today-50 where member_id=s.member_id and date=today;
    end if;
  end loop;
end $test$;
rollback;
