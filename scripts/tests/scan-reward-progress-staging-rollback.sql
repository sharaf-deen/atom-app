-- Run with psql on staging after the initial rewards migration, before the progress migration.
begin;
create temporary table reward_test_member on commit drop as
select s.member_id, s.id as sub_id, s.end_date, (now() at time zone 'Africa/Cairo')::date as today
from public.subscriptions s join public.profiles p on p.user_id = s.member_id
where p.role = 'member' and s.subscription_type = 'time' and s.status = 'active' and s.is_staff is not true
  and (now() at time zone 'Africa/Cairo')::date between s.start_date and s.end_date
  and not exists (select 1 from public.membership_refunds where subscription_id = s.id and status not in ('rejected','cancelled'))
limit 1;
delete from public.attendance where member_id in (select member_id from reward_test_member);
insert into public.attendance(member_id,date,scanned_at,valid,status,from_sessions,subscription_id,scanned_by,source)
select m.member_id,m.today-i,now()-i*interval '1 day',i<113,case when i<113 then 'ok' else 'expired' end,false,
       m.sub_id,m.member_id,'kiosk' from reward_test_member m cross join generate_series(0,113) i;
insert into public.member_scan_rewards(member_id,milestone,earned_on)
select member_id,50,today-63 from reward_test_member;
select public.atom_claim_scan_reward(r.id,m.sub_id,(select user_id from public.profiles where role='super_admin' limit 1))
from reward_test_member m join public.member_scan_rewards r on r.member_id=m.member_id and r.milestone=50;

\ir ../../supabase/migrations/20261210140000_scan_reward_progress.sql

do $test$
declare m reward_test_member%rowtype;
begin
  select * into strict m from reward_test_member;
  if not exists(select 1 from public.member_scan_reward_progress where member_id=m.member_id
      and total_days=113 and pending_rewards=1) then raise exception 'Incorrect progress or pending rewards'; end if;
  if not exists(select 1 from public.member_scan_rewards where member_id=m.member_id
      and milestone=100 and earned_on=m.today-13 and grant_id is null) then raise exception 'Wrong milestone date'; end if;
  if not exists(select 1 from public.member_scan_rewards where member_id=m.member_id and milestone=50 and grant_id is not null)
      or (select end_date from public.subscriptions where id=m.sub_id) <> m.end_date+10 then raise exception 'Existing grant changed'; end if;
  if exists(select 1 from public.member_scan_reward_progress v join public.profiles p on p.user_id=v.member_id
      where p.role is distinct from 'member') then raise exception 'Wrong role'; end if;
end $test$;
rollback;
