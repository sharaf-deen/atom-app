begin;
alter table public.crm_whatsapp_conversations add column if not exists website_at timestamptz;
create table if not exists public.crm_wa_web_refs (
 ref text primary key, expires_at timestamptz not null
);
alter table public.crm_wa_web_refs enable row level security;
revoke all on public.crm_wa_web_refs from public,anon,authenticated;
grant select,insert,delete on public.crm_wa_web_refs to service_role;
create or replace function public.atom_wa_web_inbound(
 p_number text,p_sender text,p_name text,p_external text,p_kind text,p_body text,p_at timestamptz,p_ref text
) returns text language plpgsql security invoker set search_path = '' as $$
declare
 c public.crm_whatsapp_conversations%rowtype;
 ids uuid[];
 pid uuid;
 mid uuid;
begin
 if p_at is null or p_at>now()+interval '1 minute' or p_external is null or p_external='' then return 'invalid'; end if;
 perform pg_advisory_xact_lock(hashtextextended('wa:'||p_sender,0));
 if exists(select from public.crm_whatsapp_messages where provider_message_id=p_external) then return 'duplicate'; end if;
 select * into c from public.crm_whatsapp_conversations where phone_number_id=p_number and wa_id=p_sender for update;
 if c.website_at is null or c.last_inbound_at is null or p_at>c.last_inbound_at+interval '24 hours' then
   if p_ref is null or p_ref='' then return 'unattributed'; end if;
   delete from public.crm_wa_web_refs where expires_at<now();
   insert into public.crm_wa_web_refs values(p_ref,now()+interval '2 days') on conflict do nothing;
   if not found then return 'used'; end if;
   select array_agg(id) into ids from public.prospects where phone_digits=p_sender;
   if ids is null then
     insert into public.prospects(full_name,phone,phone_digits,first_seen_at,last_submission_at)
     values(coalesce(nullif(trim(p_name),''),'WhatsApp contact'),'+'||p_sender,p_sender,p_at,p_at) returning id into pid;
   elsif cardinality(ids)=1 then pid:=ids[1]; end if;
   insert into public.crm_whatsapp_conversations(phone_number_id,wa_id,display_name,prospect_id,website_at)
   values(p_number,p_sender,nullif(p_name,''),pid,p_at)
   on conflict(phone_number_id,wa_id) do update set website_at=p_at,prospect_id=excluded.prospect_id
   returning * into c;
 elsif p_at<c.website_at then return 'older'; end if;
 insert into public.crm_whatsapp_messages(conversation_id,provider_message_id,direction,status,message_type,body,occurred_at)
 values(c.id,p_external,'inbound','received',p_kind,p_body,p_at) returning id into mid;
 update public.crm_whatsapp_conversations set last_inbound_at=greatest(last_inbound_at,p_at),
 last_message_at=greatest(last_message_at,p_at),updated_at=now() where id=c.id;
 if c.prospect_id is not null then
   update public.prospects set last_submission_at=greatest(last_submission_at,p_at),updated_at=now() where id=c.prospect_id;
   insert into public.prospect_submissions(id,prospect_id,source,ingest_channel,submitted_name,submitted_phone,message,received_at,raw_payload)
   values(mid,c.prospect_id,'contact_us','website_api',p_name,'+'||p_sender,'[WhatsApp] Website enquiry',p_at,'{"channel":"whatsapp"}');
 end if;
 return 'saved';
end $$;
revoke all on function public.atom_wa_web_inbound(text,text,text,text,text,text,timestamptz,text) from public,anon,authenticated;
grant execute on function public.atom_wa_web_inbound(text,text,text,text,text,text,timestamptz,text) to service_role;
commit;
