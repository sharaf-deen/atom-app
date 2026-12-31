begin;
set local plpgsql.check_asserts=on;
set local role service_role;
do $$
declare
 num text:=gen_random_uuid()::text;
 sender text:='201000000099';
 iid uuid; cid uuid; pid uuid; rid uuid;
 choice text;
 prof jsonb:='{"group":"kids","level":"beginner","intent":"trial","language":"en"}';
begin
 assert not exists(select from public.prospects where phone_digits=sender);
 assert not has_function_privilege('authenticated','public.atom_wa_handoff(uuid,text,text,jsonb,text)','execute');
 assert not has_function_privilege('anon','public.atom_wa_handle_task(uuid,text,uuid)','execute');
 assert public.atom_wa_web_inbound(num,sender,'Test',num,'text','Hi',now(),num)='saved';
 select id,prospect_id into strict cid,pid from public.crm_whatsapp_conversations where phone_number_id=num;
 foreach choice in array array['request','team'] loop
   update public.crm_whatsapp_conversations set menu_mode='test',menu_profile=prof where id=cid;
   update public.crm_whatsapp_messages set created_at=now()-interval '2 seconds' where conversation_id=cid;
   insert into public.crm_whatsapp_messages(conversation_id,provider_message_id,client_request_id,direction,status,message_type,body,menu_options,created_at)
   values(cid,num||choice,gen_random_uuid(),'outbound','read','interactive','Test','["request","team"]',now()-interval '1 second');
   assert public.atom_wa_web_inbound(num,sender,'Test',num||choice||'in','interactive',choice,now(),null)='saved';
   select id into strict iid from public.crm_whatsapp_messages where provider_message_id=num||choice||'in';
   assert public.atom_wa_handoff(iid,'wrong',choice,prof||jsonb_build_object('handoff',choice),'Thanks') is null;
   rid:=public.atom_wa_handoff(iid,num||choice,choice,prof||jsonb_build_object('handoff',choice),'Thanks');
   assert rid is not null;
   assert public.atom_wa_handoff(iid,num||choice,choice,prof||jsonb_build_object('handoff',choice),'Thanks') is null;
   assert exists(select from public.crm_whatsapp_conversations where id=cid and pending_handoff=iid and menu_mode='paused');
   assert (select count(*) from public.crm_whatsapp_messages where client_request_id=iid and message_type='text')=1;
   assert exists(select from public.prospects where id=pid and status='trial_requested' and next_follow_up_at<=now());
   assert (select count(*) from public.prospect_activities where activity_type='whatsapp' and submission_id=iid)=1;
   assert exists(select from public.notifications n join public.profiles p on p.user_id=n.user_id where p.role='super_admin' and n.body like '%'||iid::text and read_at is null);
   assert not public.atom_wa_handle_task(cid,num,gen_random_uuid());
   assert public.atom_wa_handle_task(cid,num,iid);
   assert not public.atom_wa_handle_task(cid,num,iid);
   assert not exists(select from public.notifications where body like '%'||iid::text and read_at is null);
 end loop;
end $$;
select 'PASS' as result;
rollback;
