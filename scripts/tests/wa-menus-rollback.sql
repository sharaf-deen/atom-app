begin;
set local plpgsql.check_asserts=on;
set local role service_role;
do $$
declare
 num text:=gen_random_uuid()::text;
 sender text:='201000000099';
 iid uuid;
 cid uuid;
 rid uuid;
begin
 assert not exists(select from public.prospects where phone_digits=sender);
 assert not has_function_privilege('authenticated','public.atom_wa_menu_reserve(uuid,text,text,jsonb,text,jsonb)','execute');
 assert public.atom_wa_web_inbound(num,sender,'Test',num,'text','Hi',now(),num)='saved';
 select id,conversation_id into strict iid,cid from public.crm_whatsapp_messages where provider_message_id=num;
 assert public.atom_wa_menu_reserve(iid,null,'start','{}','Welcome','["team"]') is null;
 update public.crm_whatsapp_conversations set menu_mode='test' where id=cid;
 rid:=public.atom_wa_menu_reserve(iid,null,'start','{}','Welcome','["team"]');
 assert rid is not null;
 assert public.atom_wa_menu_reserve(iid,null,'start','{}','Welcome','["team"]') is null;
 -- Separate timestamps in this transaction simulate separate webhook calls.
 update public.crm_whatsapp_messages set created_at=now()-interval '2 seconds' where id=iid;
 update public.crm_whatsapp_messages set created_at=now()-interval '1 second',status='queued',provider_message_id=num||'-sent' where id=rid;
 assert public.atom_wa_web_inbound(num,sender,'Test',num||'-in','interactive','Team',now(),null)='saved';
 select id into strict iid from public.crm_whatsapp_messages where provider_message_id=num||'-in';
 assert public.atom_wa_menu_reserve(iid,'wrong','team','{}','', '[]') is null;
 assert public.atom_wa_menu_reserve(iid,num||'-sent','fees','{}','', '[]') is null;
 assert (select menu_mode from public.crm_whatsapp_conversations where id=cid)='test';
 assert public.atom_wa_menu_reserve(iid,num||'-sent','team','{"handoff":"team"}','', '[]') is null;
 assert (select menu_mode from public.crm_whatsapp_conversations where id=cid)='paused';
 assert (select count(*) from public.crm_whatsapp_messages where conversation_id=cid)=3;
end $$;
select 'PASS' as result;
rollback;
