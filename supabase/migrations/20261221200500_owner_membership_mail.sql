-- Service-only transactional outbox. No provider calls inside business writes.
create table public.owner_membership_mail(
 id uuid primary key default gen_random_uuid(), occurred_at timestamptz not null default clock_timestamp(),
 kind text not null, data jsonb not null, report_day date unique,
 ready_at timestamptz not null default clock_timestamp()+interval '5 seconds',
 attempts int not null default 0, first_attempt timestamptz, lease uuid,
 sent_at timestamptz, provider_id text, failure text, envelope jsonb
);
create index owner_mail_due on public.owner_membership_mail(ready_at) where sent_at is null;
create index owner_mail_time on public.owner_membership_mail(occurred_at);
alter table public.owner_membership_mail enable row level security;
revoke all on public.owner_membership_mail from public,anon,authenticated;
grant select,update on public.owner_membership_mail to service_role;
create table public.owner_mail_clock(
 singleton boolean primary key default true check(singleton),
 since timestamptz not null default clock_timestamp(),
 nonce uuid, deadline timestamptz, last_seen timestamptz, configured boolean, last_request bigint
);
alter table public.owner_mail_clock enable row level security;
revoke all on public.owner_mail_clock from public,anon,authenticated;

create function public.capture_owner_membership() returns trigger
language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare
 s public.subscriptions%rowtype;
 u public.membership_upgrades%rowtype;
 p public.subscription_payments%rowtype;
 who uuid;
 mid uuid;
 k text;
 meta jsonb:='{}';
 extra jsonb;
 cash numeric:=0;
 returned numeric:=0;
 method text;
 catalog numeric;
 paid_date timestamptz;
begin
 if tg_table_name='subscriptions' then
   if tg_op='DELETE' then s:=old; k:='delete'; else s:=new; end if;
   if s.is_staff then return null; end if;
   if tg_op='INSERT' then
     select * into u from public.membership_upgrades where to_subscription_id=s.id;
     select * into p from public.subscription_payments where subscription_id=s.id order by created_at,id limit 1;
     select operation,actor_id into k,who from public.atom_subscription_idempotency where subscription_id=s.id limit 1;
     who:=coalesce(u.approved_by,who,p.created_by);
     cash:=coalesce(p.amount,0);
     method:=p.payment_method;
     paid_date:=p.paid_at;
     if u.id is not null then
       k:='upgrade';
       catalog:=u.target_list_price_egp;
       meta:=jsonb_build_object('credit',u.transferred_credit_egp,'price',u.target_price_egp,
         'discount',u.promotion_discount_egp,'promotion',u.promotion_title_snapshot,'previous',u.from_plan);
     elsif coalesce(s.amount,0)+coalesce(s.amount_due,0)=0 then k:='gift';
     else
       k:=coalesce(k,'sale');
       select case when count(*)=1 then max(price_egp) end into catalog from public.packages_pricing
         where type='membership' and is_active and qty::text||left(unit::text,1)=s.plan;
     end if;
   elsif tg_op='UPDATE' then
     if new.status='cancelled' and old.status is distinct from new.status then
       if exists(select from public.membership_upgrades where from_subscription_id=s.id) then return null; end if;
       k:='cancel';
       select subscription_impact_applied_by into who from public.membership_refunds
        where subscription_id=s.id order by subscription_impact_applied_at desc nulls last limit 1;
     elsif new.status='expired' and old.status='active' and (old.end_date is null or old.end_date >= (now() at time zone 'Africa/Cairo')::date) then
       k:='earlyEnd';
     elsif new.amount_due is distinct from old.amount_due and new.amount is not distinct from old.amount then
       k:='balance'; meta:=jsonb_build_object('oldDue',old.amount_due);
     else return null;
     end if;
   end if;
 elsif tg_table_name='subscription_payments' then
   if tg_op='DELETE' then p:=old; else p:=new; end if;
   select * into s from public.subscriptions where id=p.subscription_id;
   if tg_op='INSERT' then
     -- The earlier deferred insert trigger already included this initial receipt.
     if exists(select from public.owner_membership_mail where occurred_at>=transaction_timestamp()
       and data->>'receipt'=p.id::text and kind in ('create','renew','sale','upgrade','gift')) then return null; end if;
     k:='settle'; who:=p.created_by; cash:=p.amount;
   elsif tg_op='DELETE' then k:='void';
   else
     if (old.amount,old.payment_method,old.paid_at) is not distinct from
        (new.amount,new.payment_method,new.paid_at) then return null; end if;
     k:='correction';
     meta:=jsonb_build_object('oldAmount',old.amount,'oldMethod',old.payment_method,'oldDate',old.paid_at);
     select corrected_by into who from (
       select corrected_by,corrected_at from public.subscription_payment_method_corrections where payment_id=p.id
       union all select corrected_by,corrected_at from public.subscription_payment_date_corrections where payment_id=p.id
       union all select corrected_by,corrected_at from public.payment_validation_corrections where source_id=p.id
     ) c where corrected_at>=transaction_timestamp() order by corrected_at desc limit 1;
   end if;
   method:=p.payment_method; paid_date:=p.paid_at; mid:=p.member_id;
 elsif tg_table_name='membership_refunds' then
   if new.status<>'paid' or (tg_op='UPDATE' and old.status='paid') then return null; end if;
   select * into s from public.subscriptions where id=new.subscription_id;
   k:='refund'; who:=new.paid_by; mid:=new.member_id; returned:=new.amount;
   method:=new.refund_method; paid_date:=new.paid_at;
 elsif tg_table_name='profiles' then
   if new.role<>'vip' or (tg_op='UPDATE' and old.role='vip') then return null; end if;
   k:='vip'; mid:=new.user_id;
 elsif tg_table_name='subscription_complimentary_extensions' then
   if new.transfer_from_subscription_id is not null then return null; end if;
   select * into s from public.subscriptions where id=new.subscription_id;
   if tg_op='INSERT' then k:='extension'; who:=new.granted_by;
   elsif old.reversed_at is null and new.reversed_at is not null then k:='reverse'; who:=new.reversed_by;
   else return null; end if;
   meta:=jsonb_build_object('days',new.days);
 end if;
 mid:=coalesce(mid,s.member_id);
 who:=coalesce(who,auth.uid());
 select jsonb_build_object('name',concat_ws(' ',m.first_name,m.last_name),'code',m.member_id,
   'program',(select string_agg(program_name_snapshot,', ') from public.member_program_enrollments
               where is_current and member_user_id=mid))
 into extra from public.profiles m where user_id=mid;
 insert into public.owner_membership_mail(kind,data) values(k,coalesce(extra,'{}')||jsonb_build_object(
   'member',mid,'actor',who,'subscription',s.id,'plan',s.plan,'sessions',s.sessions_total,
   'start',s.start_date,'end',s.end_date,'totalPaid',s.amount,'due',s.amount_due,
   'cash',cash,'refund',returned,'method',method,'paymentDate',paid_date,'paymentAmount',p.amount,'receipt',p.id,
   'catalog',catalog,'price',coalesce(s.amount,0)+coalesce(s.amount_due,0))||meta);
 return null;
exception when others then
 raise warning 'Owner membership capture failed on %: %',tg_table_name,sqlstate;
 return null;
end $$;
revoke all on function public.capture_owner_membership() from public,anon,authenticated;
create constraint trigger owner_mail_sale after insert or update or delete on public.subscriptions
 deferrable initially deferred for each row execute function public.capture_owner_membership();
create constraint trigger owner_mail_receipt after insert or update or delete on public.subscription_payments
 deferrable initially deferred for each row execute function public.capture_owner_membership();
create constraint trigger owner_mail_refund after insert or update on public.membership_refunds
 deferrable initially deferred for each row execute function public.capture_owner_membership();
create constraint trigger owner_mail_vip after insert or update of role on public.profiles
 deferrable initially deferred for each row execute function public.capture_owner_membership();
create constraint trigger owner_mail_extension after insert or update on public.subscription_complimentary_extensions
 deferrable initially deferred for each row execute function public.capture_owner_membership();

-- Arm only on production. Local reset / staging never automatically contact the site.
create function public.tick_owner_mail() returns void language plpgsql security definer
set search_path=pg_catalog,public,pg_temp as $$
declare
 c public.owner_mail_clock%rowtype;
 until_at timestamptz;
 token uuid:=gen_random_uuid();
 req bigint;
begin
 select * into c from public.owner_mail_clock for update skip locked;
 if not found then return; end if;
 until_at:=((c.since at time zone 'Africa/Cairo')::date+time '23:00') at time zone 'Africa/Cairo';
 if until_at<=c.since then
   until_at:=((c.since at time zone 'Africa/Cairo')::date+1+time '23:00') at time zone 'Africa/Cairo';
 end if;
 if now()>=until_at then
   insert into public.owner_membership_mail(kind,report_day,data,ready_at)
     values('daily',(until_at at time zone 'Africa/Cairo')::date,
       jsonb_build_object('from',c.since,'to',until_at),now()) on conflict(report_day) do nothing;
   update public.owner_mail_clock set since=until_at;
   delete from public.owner_membership_mail where sent_at<now()-interval '35 days';
 end if;
 if c.last_seen is not null and not exists(select from public.owner_membership_mail
   where sent_at is null and ready_at<=now() and attempts<12) then return; end if;
 update public.owner_mail_clock set nonce=token,deadline=now()+interval '55 seconds';
 select net.http_post(url:='https://atom-app-one.vercel.app/api/internal/owner-mail',
    headers:=jsonb_build_object('Content-Type','application/json'),
    body:=jsonb_build_object('nonce',token),timeout_milliseconds:=45000) into req;
 update public.owner_mail_clock set last_request=req;
end $$;
revoke all on function public.tick_owner_mail() from public,anon,authenticated,service_role;

create function public.claim_owner_mail(token uuid, mail_ready boolean)
returns setof public.owner_membership_mail language plpgsql security definer
set search_path=pg_catalog,public,pg_temp as $$
begin
 update public.owner_mail_clock set nonce=null,last_seen=clock_timestamp(),configured=mail_ready
 where nonce=token and deadline>clock_timestamp();
 if not found then raise exception 'Invalid wakeup'; end if;
 if not mail_ready then return; end if;
 with attribution as (
   select e.id,coalesce((e.data->>'actor')::uuid,(
     select a.actor_user_id from public.audit_logs a where a.target_user_id=(e.data->>'member')::uuid
       and a.created_at between e.occurred_at-interval '5 seconds' and e.occurred_at+interval '30 seconds'
       and ((a.action in ('subscription_update','subscription_deleted','subscription_due_settle','subscription_create','subscription_renew')
            and a.action_details->>'subscription_id'=e.data->>'subscription')
         or (e.kind='vip' and a.action='set_role'))
       order by abs(extract(epoch from a.created_at-e.occurred_at)) limit 1
   )) as actor from public.owner_membership_mail e
   where e.sent_at is null and e.attempts=0 and e.kind<>'daily'
 )
 update public.owner_membership_mail e set data=e.data||jsonb_build_object('operator',concat_ws(' ',p.first_name,p.last_name))
 from attribution a join public.profiles p on p.user_id=a.actor where e.id=a.id;
 return query
 with batch as (
  select id from public.owner_membership_mail where sent_at is null and ready_at<=now()
   and attempts<12 order by occurred_at limit 5 for update skip locked
 )
 update public.owner_membership_mail e set lease=gen_random_uuid(),ready_at=now()+interval '2 minutes',
   attempts=attempts+1,first_attempt=coalesce(first_attempt,now())
 from batch where batch.id=e.id returning e.*;
end $$;
revoke all on function public.claim_owner_mail(uuid,boolean) from public,anon,authenticated;
grant execute on function public.claim_owner_mail(uuid,boolean) to service_role;
