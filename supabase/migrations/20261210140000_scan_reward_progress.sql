-- One qualifying Cairo attendance date per member, shared by the progress read
-- model and historical milestone recovery.
create view public.member_reward_attendance_days with (security_invoker = true) as
select distinct a.member_id, a.date as attendance_day
from public.attendance a
join public.subscriptions s on s.id = a.subscription_id
join public.profiles p on p.user_id = a.member_id
where p.role = 'member' and a.valid and a.status = 'ok' and a.source = 'kiosk'
  and s.subscription_type = 'time' and s.is_staff is not true
  and a.date <= (now() at time zone 'Africa/Cairo')::date;

create view public.member_scan_reward_progress with (security_invoker = true) as
select p.user_id as member_id,
  (select count(*)::integer from public.member_reward_attendance_days d
   where d.member_id = p.user_id) as total_days,
  (select count(*)::integer from public.member_scan_rewards r
   where r.member_id = p.user_id and r.grant_id is null) as pending_rewards
from public.profiles p where p.role = 'member';

revoke all on public.member_reward_attendance_days, public.member_scan_reward_progress
  from public, anon, authenticated;
grant select on public.member_reward_attendance_days, public.member_scan_reward_progress to service_role;

-- Preserve grants already claimed (including reversed grants) and existing pending rewards.
insert into public.member_scan_rewards(member_id, milestone, earned_on)
select member_id, day_number::integer, attendance_day from (
  select member_id, attendance_day,
    row_number() over (partition by member_id order by attendance_day) as day_number
  from public.member_reward_attendance_days
) numbered where day_number % 50 = 0
on conflict (member_id, milestone) do nothing;
