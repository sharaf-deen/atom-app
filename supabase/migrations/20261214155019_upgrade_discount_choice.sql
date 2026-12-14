-- Keep v1 available during rollout. Both the preview and the locked transaction
-- resolve exactly one price, before applying the existing paid-day credit.
create function public.membership_upgrade_price_v2(
 p_target_plan text, p_effective_date date, p_list_price numeric,
 p_discount_mode text, p_discount_value numeric)
returns jsonb language plpgsql stable security invoker set search_path = public, pg_temp
as $price$
declare
 rate numeric;
 kind text;
 label text;
 saving numeric;
 offer jsonb;
begin
 if p_discount_mode is null or p_discount_mode not in ('none','active','family15','family20','percent','amount')
    or p_list_price is null or p_list_price<=0 or p_effective_date is null
    or p_target_plan is null or p_target_plan not in ('1m','3m','6m','12m')
    or (p_discount_mode in ('percent','amount')) <> (p_discount_value is not null) then
   raise exception 'INVALID_DISCOUNT_CHOICE' using errcode='22023';
 end if;
 if p_discount_mode='active' then
   offer:=public.membership_upgrade_promotion_price_v1(p_target_plan,p_effective_date,p_list_price);
   if offer->>'promotionId' is null then
     raise exception 'NO_ELIGIBLE_PROMOTION' using errcode='22023';
   end if;
   return offer;
 end if;
 if p_discount_mode='none' then
   saving:=0;
 else
   if p_target_plan='1m' then raise exception 'DISCOUNT_REQUIRES_THREE_MONTHS' using errcode='22023'; end if;
   rate:=case p_discount_mode when 'family15' then 15 when 'family20' then 20 else p_discount_value end;
   kind:=case when p_discount_mode='amount' then 'amount' else 'percent' end;
   label:=case when p_discount_mode in ('family15','family20') then 'Family discount' else 'Manual promotion' end;
   saving:=case when kind='amount' then rate else round(p_list_price*rate/100,2) end;
   if rate<>round(rate,2) or saving<=0 or saving>=p_list_price then
     raise exception 'INVALID_DISCOUNT_VALUE' using errcode='22023';
   end if;
 end if;
 return jsonb_build_object('listPriceEGP',p_list_price,'discountEGP',saving,
   'finalPriceEGP',p_list_price-saving,'promotionId',null,'promotionTitle',label,
   'discountType',kind,'discountValue',rate);
end;
$price$;

-- Same ledger, locks and audit trail as the 20261125074500 transaction.
CREATE OR REPLACE FUNCTION public.apply_membership_upgrade_v2(p_discount_mode text, p_discount_value numeric, p_expected_promotion_id uuid, p_from_subscription_id uuid, p_to_plan text, p_payment_date date, p_payment_method text, p_actor uuid, p_idempotency_key uuid, p_expected_credit numeric, p_expected_due numeric, p_receipt_attested boolean, p_bank_reference text DEFAULT NULL::text, p_approval_note text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
 v_old public.subscriptions%rowtype;
 v_old_credit numeric(12,2):=0;
 v_cash numeric(12,2):=0;
 v_total_paid numeric(12,2):=0;
 v_price numeric(12,2);
 v_base_price numeric(12,2);
 v_discount numeric(12,2):=0;
 v_promotion jsonb;
 v_promotion_id uuid;
 v_pkg_count integer;
 v_days integer;
 v_left integer;
 v_credit numeric(12,2);
 v_due numeric(12,2);
 v_today date:=(now() at time zone 'Africa/Cairo')::date;
 v_end date;
 v_bonus_days integer:=0;
 v_new_id uuid;
 v_payment_id uuid;
 v_upgrade_id uuid;
 v_existing public.membership_upgrades%rowtype;
 v_fingerprint jsonb;
 v_role text;
 v_source_order integer;
 v_target_order integer;
begin
 if p_actor is null or p_idempotency_key is null or p_from_subscription_id is null then
   raise exception 'MISSING_REQUIRED_INPUT' using errcode='22023';
 end if;
 select role into v_role from public.profiles where user_id=p_actor;
 if v_role is distinct from 'super_admin' then raise exception 'SUPER_ADMIN_REQUIRED' using errcode='42501'; end if;
 if p_to_plan not in ('1w','1m','3m','6m','12m')
   or p_payment_method not in ('cash','instapay','card','bank_transfer') then
   raise exception 'INVALID_PLAN_OR_PAYMENT_METHOD' using errcode='22023';
 end if;
 if p_payment_date is null or p_payment_date>v_today then
   raise exception 'INVALID_PAYMENT_DATE' using errcode='22023';
 end if;
 if p_expected_credit is null or p_expected_due is null or
    p_expected_credit<0 or p_expected_due<0 then
   raise exception 'EXPECTED_AMOUNTS_REQUIRED' using errcode='22023';
 end if;
 if p_receipt_attested is distinct from true then raise exception 'RECEIPT_ATTESTATION_REQUIRED' using errcode='22023'; end if;
 if p_payment_method in ('instapay','bank_transfer') and length(trim(coalesce(p_bank_reference,'')))<3 then
   raise exception 'BANK_REFERENCE_REQUIRED' using errcode='22023';
 end if;
 v_fingerprint=jsonb_build_object('discount_mode',p_discount_mode,'discount_value',p_discount_value,'promotion_id',p_expected_promotion_id,'old',p_from_subscription_id,'target',p_to_plan,
  'payment_date',p_payment_date,'method',p_payment_method,'expected_credit',p_expected_credit,
  'expected_due',p_expected_due,'bank_ref',coalesce(trim(p_bank_reference),''),'note',coalesce(trim(p_approval_note),''));
 select * into v_existing from public.membership_upgrades where idempotency_key=p_idempotency_key;
 if found then
   if v_existing.request_fingerprint<>v_fingerprint or v_existing.approved_by<>p_actor then
     raise exception 'IDEMPOTENCY_KEY_REUSED_WITH_DIFFERENT_PAYLOAD' using errcode='23505';
   end if;
   return jsonb_build_object('ok',true,'already_applied',true,'upgrade_id',v_existing.id,
     'subscription_id',v_existing.to_subscription_id,'payment_id',v_existing.additional_payment_id);
 end if;
 select * into v_old from public.subscriptions where id=p_from_subscription_id for update;
 if not found then raise exception 'SUBSCRIPTION_NOT_FOUND' using errcode='P0002'; end if;
 -- Re-check after row lock: a concurrent request may have just committed with this key.
 select * into v_existing from public.membership_upgrades where idempotency_key=p_idempotency_key;
 if found then
   if v_existing.request_fingerprint<>v_fingerprint or v_existing.approved_by<>p_actor then
     raise exception 'IDEMPOTENCY_KEY_REUSED_WITH_DIFFERENT_PAYLOAD' using errcode='23505';
   end if;
   return jsonb_build_object('ok',true,'already_applied',true,'upgrade_id',v_existing.id,
     'subscription_id',v_existing.to_subscription_id,'payment_id',v_existing.additional_payment_id);
 end if;
 if v_old.status<>'active' or v_old.subscription_type<>'time'
   or v_old.start_date>v_today or v_old.end_date<v_today then
   raise exception 'SUBSCRIPTION_NOT_ACTIVE' using errcode='23514';
 end if;
 v_source_order=array_position(array['1w','1m','3m','6m','12m'],v_old.plan);
 v_target_order=array_position(array['1w','1m','3m','6m','12m'],p_to_plan);
 if v_source_order is null or v_target_order is null or v_target_order<=v_source_order then
   raise exception 'TARGET_MUST_BE_HIGHER' using errcode='23514';
 end if;
 if coalesce(v_old.amount_due,0)<>0 then
   raise exception 'OLD_SUBSCRIPTION_HAS_DUES' using errcode='23514';
 end if;
 if (v_old.frozen_until is not null and v_old.frozen_until>=v_today)
   or exists(select 1 from public.subscription_freezes where subscription_id=v_old.id and cleared_at is null) then
   raise exception 'FROZEN_SUBSCRIPTION_REQUIRES_REVIEW' using errcode='23514';
 end if;
 if exists(select 1 from public.membership_refunds
   where subscription_id=v_old.id and status not in ('rejected','cancelled')) then
   raise exception 'EXISTING_REFUND_REQUIRES_REVIEW' using errcode='23514';
 end if;
 if exists(select 1 from public.membership_renewal_requests
   where member_id=v_old.member_id and status not in ('completed','rejected','cancelled')) then
   raise exception 'OPEN_RENEWAL_REQUEST_REQUIRES_REVIEW' using errcode='23514';
 end if;
 if exists(select 1 from public.subscriptions s where s.member_id=v_old.member_id
   and s.id<>v_old.id and s.status='active'
   and (s.end_date is null or s.end_date>=v_today)) then
   raise exception 'OTHER_ACTIVE_OR_SCHEDULED_SUBSCRIPTION_REQUIRES_REVIEW' using errcode='23514';
 end if;
 if exists(select 1 from public.profiles p where p.user_id=v_old.member_id and p.archived_at is not null) then
   raise exception 'ARCHIVED_MEMBER_REQUIRES_REVIEW' using errcode='23514';
 end if;
  if exists(select 1 from public.membership_upgrades where from_subscription_id=v_old.id) then
   raise exception 'ALREADY_UPGRADED' using errcode='23505';
 end if;
 select coalesce(sum(amount),0)::numeric(12,2) into v_cash
   from public.subscription_payments where subscription_id=v_old.id;
 if abs(v_cash-coalesce(v_old.amount,0))>0.01 then
   raise exception 'PAYMENT_LEDGER_MISMATCH' using errcode='23514';
 end if;
 select coalesce(transferred_credit_egp,0) into v_old_credit
   from public.membership_upgrades where to_subscription_id=v_old.id;
 v_old_credit:=coalesce(v_old_credit,0);
 v_total_paid:=v_cash+v_old_credit;
 v_days:=coalesce(v_old.paid_end_date,v_old.end_date)-v_old.start_date+1;
 v_left:=coalesce(v_old.paid_end_date,v_old.end_date)-v_today+1;
 if v_days<=0 or v_left<=0 or v_left>v_days then
   raise exception 'INVALID_COVERAGE' using errcode='23514';
 end if;
 v_credit:=round(v_total_paid*v_left/v_days,2);
 select count(*),max(price_egp) into v_pkg_count,v_price from public.packages_pricing
   where type='membership' and is_active=true
   and ((p_to_plan='1w' and unit='week' and qty=1)
     or (p_to_plan<>'1w' and unit='month' and qty=case p_to_plan
       when '1m' then 1 when '3m' then 3 when '6m' then 6 when '12m' then 12 else 0 end));
 if v_pkg_count<>1 or v_price is null or v_price<0 then
   raise exception 'PRICE_NOT_UNIQUE_OR_UNAVAILABLE' using errcode='23514';
 end if;
 v_base_price:=v_price;
 v_promotion:=public.membership_upgrade_price_v2(p_to_plan,v_today,v_base_price,p_discount_mode,p_discount_value);
 v_price:=(v_promotion->>'finalPriceEGP')::numeric(12,2);
 v_discount:=(v_promotion->>'discountEGP')::numeric(12,2);
 v_promotion_id:=nullif(v_promotion->>'promotionId','')::uuid;
 if v_credit>v_price then raise exception 'CREDIT_EXCEEDS_PLAN_PRICE' using errcode='23514'; end if;
 v_due:=round(v_price-v_credit,2);
 if v_promotion_id is distinct from p_expected_promotion_id or v_credit<>p_expected_credit or v_due<>p_expected_due then
   raise exception 'QUOTE_STALE_RECALCULATE' using errcode='23514';
 end if;
 -- Do not silently append a backdated receipt into an already validated daily
 -- batch: explicitly reopen/revalidate the original business date first.
 if v_due>0 and exists(
   select 1 from public.payment_validation_batches b
   where b.payment_method=p_payment_method and b.validated_at is not null
    and b.deleted_at is null
    and (
       (b.validation_mode='daily' and b.business_date=p_payment_date)
       or (b.validation_mode='cash_period'
         and p_payment_date between
             (b.period_from at time zone 'Africa/Cairo')::date
             and (b.period_to at time zone 'Africa/Cairo')::date)
    )
 ) then
   raise exception 'PAYMENT_DATE_ALREADY_VALIDATED_REQUIRES_RECONCILIATION' using errcode='23514';
 end if;
  v_end:=case p_to_plan
   when '1w' then v_today+6
   when '1m' then (v_today+interval '1 month')::date
   when '3m' then (v_today+interval '3 months')::date
   when '6m' then (v_today+interval '6 months')::date
   when '12m' then (v_today+interval '12 months')::date
   else null end;
 v_bonus_days:=greatest(v_old.end_date-coalesce(v_old.paid_end_date,v_old.end_date),0);
 -- Preserve old contracted dates and every historical payment; cancellation ends its active coverage.
 update public.subscriptions set status='cancelled' where id=v_old.id;
 insert into public.subscriptions(member_id,subscription_type,plan,start_date,end_date,paid_end_date,status,amount,amount_due,
  payment_method,paid_at)
 values(v_old.member_id,'time',p_to_plan,v_today,v_end+v_bonus_days,
   case when v_bonus_days>0 then v_end else null end,'active',v_due,0,p_payment_method,
   case when v_due>0 then (p_payment_date::timestamp+interval '12 hours') at time zone 'UTC' else null end)
 returning id into v_new_id;
 if v_bonus_days>0 then
   insert into public.subscription_complimentary_extensions
    (subscription_id,request_key,days,reason,internal_note,granted_by,
     previous_end_date,resulting_end_date,transfer_from_subscription_id)
   values(v_new_id,gen_random_uuid(),v_bonus_days,'Upgrade transfer',
     'Complimentary access transferred without monetary credit from '||v_old.id,
     p_actor,v_end,v_end+v_bonus_days,v_old.id);
 end if;
 if v_due>0 then
   insert into public.subscription_payments(subscription_id,member_id,amount,payment_method,note,created_by,paid_at)
   values(v_new_id,v_old.member_id,v_due,p_payment_method,
      'Membership upgrade; old subscription '||v_old.id||'; bank reference: '||coalesce(trim(p_bank_reference),''),
      p_actor,(p_payment_date::timestamp+interval '12 hours') at time zone 'UTC')
   returning id into v_payment_id;
 end if;
 insert into public.membership_upgrades(member_id,from_subscription_id,to_subscription_id,
  from_plan,to_plan,original_start_date,original_end_date,effective_date,payment_date,
  original_paid_egp,previously_carried_credit_egp,remaining_days,original_days,transferred_credit_egp,
  target_price_egp,additional_payment_egp,additional_payment_id,payment_method,
  bank_reference,receipt_attested,approved_by,approval_note,idempotency_key,request_fingerprint,
  target_list_price_egp,promotion_id,promotion_discount_egp,promotion_title_snapshot,promotion_discount_type_snapshot,promotion_discount_value_snapshot)
 values(v_old.member_id,v_old.id,v_new_id,v_old.plan,p_to_plan,v_old.start_date,coalesce(v_old.paid_end_date,v_old.end_date),v_today,p_payment_date,
  v_cash,v_old_credit,v_left,v_days,v_credit,v_price,v_due,v_payment_id,p_payment_method,
  nullif(trim(p_bank_reference),''),true,p_actor,nullif(trim(p_approval_note),''),p_idempotency_key,v_fingerprint,
  v_base_price,v_promotion_id,v_discount,
  nullif(v_promotion->>'promotionTitle',''),nullif(v_promotion->>'discountType',''),
  nullif(v_promotion->>'discountValue','')::numeric)
 returning id into v_upgrade_id;
 return jsonb_build_object('ok',true,'already_applied',false,'upgrade_id',v_upgrade_id,
  'subscription_id',v_new_id,'payment_id',v_payment_id,'credit_egp',v_credit,
  'payment_amount_egp',v_due,'effective_date',v_today,'payment_date',p_payment_date,
  'list_price_egp',v_base_price,'discount_egp',v_discount,'promotion_id',v_promotion_id);
end $function$;
revoke all on function public.membership_upgrade_price_v2(text,date,numeric,text,numeric) from public,anon,authenticated;
grant execute on function public.membership_upgrade_price_v2(text,date,numeric,text,numeric) to service_role;
revoke all on function public.apply_membership_upgrade_v2(text,numeric,uuid,uuid,text,date,text,uuid,uuid,numeric,numeric,boolean,text,text) from public,anon,authenticated;
grant execute on function public.apply_membership_upgrade_v2(text,numeric,uuid,uuid,text,date,text,uuid,uuid,numeric,numeric,boolean,text,text) to service_role;
