-- A milestone is earned by attendance. Only a separate, manual claim extends access.
create table public.member_scan_rewards (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.profiles(user_id),
  milestone integer not null check (milestone > 0 and milestone % 50 = 0),
  earned_on date not null,
  grant_id uuid unique references public.subscription_complimentary_extensions(id),
  unique (member_id, milestone)
);
alter table public.member_scan_rewards enable row level security;
revoke all on public.member_scan_rewards from public, anon, authenticated;
grant select, insert, update on public.member_scan_rewards to service_role;

create function public.atom_scan_with_reward(p_member_id uuid, p_actor_id uuid, p_device_tag text)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  scan jsonb;
  days_attended integer;
  reward_id uuid;
  today date := (now() at time zone 'Africa/Cairo')::date;
begin
  -- The underlying scan takes a per-member transaction lock, held through the insert below.
  scan := public.atom_atomic_member_scan(p_member_id, p_actor_id, p_device_tag);
  -- Only a newly accepted time-plan scan carries expires_on. Repeats and refusals do not.
  if not (scan ? 'expires_on') or not exists (
    select 1 from public.profiles where user_id = p_member_id and role = 'member'
  ) or not exists (
    select 1 from public.subscriptions where id = (scan->>'subscription_id')::uuid and is_staff is not true
  ) then return scan; end if;

  select count(distinct a.date) into days_attended
  from public.attendance a join public.subscriptions s on s.id = a.subscription_id
  where a.member_id = p_member_id and a.valid and a.status = 'ok' and a.source = 'kiosk'
    and a.date <= today and s.subscription_type = 'time' and s.is_staff is not true;
  if days_attended > 0 and days_attended % 50 = 0 then
    insert into public.member_scan_rewards(member_id, milestone, earned_on)
    values (p_member_id, days_attended, today)
    on conflict (member_id, milestone) do nothing returning id into reward_id;
    if reward_id is not null then
      scan := scan || jsonb_build_object('reward_id', reward_id);
    end if;
  end if;
  return scan;
end $$;

create function public.atom_claim_scan_reward(p_reward_id uuid, p_subscription_id uuid, p_actor uuid)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  reward public.member_scan_rewards%rowtype;
  result jsonb;
begin
  if not exists (select 1 from public.profiles where user_id = p_actor and role = 'super_admin') then
    raise exception 'SUPER_ADMIN_REQUIRED' using errcode = '42501';
  end if;
  select r.* into reward from public.member_scan_rewards r
    join public.profiles p on p.user_id = r.member_id and p.role = 'member'
    join public.subscriptions s on s.member_id = r.member_id
    where s.subscription_type = 'time' and s.is_staff is not true and r.id = p_reward_id and s.id = p_subscription_id for update of r;
  if not found then raise exception 'REWARD_NOT_FOUND' using errcode = 'P0002'; end if;
  if reward.grant_id is not null then
    return jsonb_build_object('ok', true, 'already_applied', true, 'grant_id', reward.grant_id);
  end if;
  result := public.atom_grant_complimentary_days_v1(
    p_subscription_id, 10, 'Loyalty reward', format('%s attendance days', reward.milestone), p_actor, reward.id);
  update public.member_scan_rewards set grant_id = (result->>'grant_id')::uuid where id = reward.id;
  return result;
end $$;

revoke all on function public.atom_scan_with_reward(uuid,uuid,text), public.atom_claim_scan_reward(uuid,uuid,uuid)
  from public, anon, authenticated;
grant execute on function public.atom_scan_with_reward(uuid,uuid,text), public.atom_claim_scan_reward(uuid,uuid,uuid)
  to service_role;
