begin;
alter table public.prospects drop constraint prospects_status_chk,
 add constraint prospects_status_chk check(status in ('new','contacted','awaiting_reply','trial_requested','trial_booked','trial_completed','joined','lost'));
-- The inbound UUID identifies one outstanding task. No second FK between chats and messages.
alter table public.crm_whatsapp_conversations add column pending_handoff uuid;
create index crm_wa_pending_idx on public.crm_whatsapp_conversations(phone_number_id) where pending_handoff is not null;

create function public.atom_wa_handoff(p_input uuid,p_parent text,p_choice text,p_profile jsonb,p_body text)
returns uuid language plpgsql security invoker set search_path='' as $$
declare
 c public.crm_whatsapp_conversations%rowtype;
 m public.crm_whatsapp_messages%rowtype;
 prev public.crm_whatsapp_messages%rowtype;
 rid uuid;
 heading text;
begin
 if p_choice is null or p_choice not in ('team','request') or p_parent is null or nullif(trim(p_body),'') is null then return null; end if;
 select * into m from public.crm_whatsapp_messages where id=p_input and direction='inbound' and message_type='interactive';
 if not found or m.occurred_at<now()-interval '15 minutes' or m.occurred_at>now()+interval '1 minute' then return null; end if;
 select * into c from public.crm_whatsapp_conversations where id=m.conversation_id and website_at is not null for update;
 if not found or c.menu_mode='paused' or c.pending_handoff is not null or c.last_inbound_at is distinct from m.occurred_at then return null; end if;
 if c.menu_mode<>'test' and not exists(select from public.crm_wa_menu_settings where phone_number_id=c.phone_number_id and enabled) then return null; end if;
 if (select id from public.crm_whatsapp_messages where conversation_id=c.id order by created_at desc,id desc limit 1)<>m.id then return null; end if;
 select * into prev from public.crm_whatsapp_messages where conversation_id=c.id and id<>m.id order by created_at desc,id desc limit 1;
 if prev.direction is distinct from 'outbound' or prev.provider_message_id is distinct from p_parent
   or prev.status in ('failed','sending') or not coalesce(prev.menu_options ? p_choice,false) then return null; end if;
 if p_profile is distinct from (c.menu_profile || jsonb_build_object('handoff',p_choice)) then return null; end if;
 if p_choice='request' and (coalesce(p_profile->>'intent','') not in ('trial','times')
    or coalesce(p_profile->>'group','') not in ('adult','baby','kids','teens','girls1','girls2')
    or coalesce(p_profile->>'level','') not in ('beginner','experienced')) then return null; end if;

 insert into public.crm_whatsapp_messages(conversation_id,client_request_id,direction,status,message_type,body)
 values(c.id,m.id,'outbound','sending','text',p_body) on conflict(client_request_id) do nothing returning id into rid;
 if rid is null then return null; end if;
 heading:=case when p_choice='request' then 'WhatsApp · Trial Requested' else 'WhatsApp · Team requested' end;
 update public.crm_whatsapp_conversations set menu_profile=p_profile,menu_mode='paused',pending_handoff=m.id,
   last_message_at=greatest(last_message_at,now()),updated_at=now() where id=c.id;
 if c.prospect_id is not null then
   update public.prospects set status=case when p_choice='request' then 'trial_requested' else status end,
     next_follow_up_at=least(next_follow_up_at,now()),updated_by=null
     where id=c.prospect_id and status in ('new','contacted','awaiting_reply','trial_requested') and linked_member_id is null;
   insert into public.prospect_activities(prospect_id,submission_id,activity_type,summary,details)
   values(c.prospect_id,(select id from public.prospect_submissions where id=m.id and prospect_id=c.prospect_id),
     'whatsapp',heading, jsonb_build_object('group',p_profile->>'group','level',p_profile->>'level','language',p_profile->>'language'));
 end if;
 insert into public.notifications(member_id,user_id,kind,title,body)
 select user_id,user_id,'system',heading,'Review in WhatsApp Business Inbox · '||m.id::text
 from public.profiles where role='super_admin' and archived_at is null;
 return rid;
end $$;

create function public.atom_wa_handle_task(p_chat uuid,p_number text,p_task uuid)
returns boolean language plpgsql security invoker set search_path='' as $$
begin
 update public.crm_whatsapp_conversations set pending_handoff=null, updated_at=now()
 where id=p_chat and phone_number_id=p_number and website_at is not null and pending_handoff=p_task;
 if not found then return false; end if;
 update public.notifications set read_at=now() where kind='system' and read_at is null
 and body='Review in WhatsApp Business Inbox · '||p_task::text;
 return true;
end $$;
revoke all on function public.atom_wa_handoff(uuid,text,text,jsonb,text),public.atom_wa_handle_task(uuid,text,uuid) from public,anon,authenticated;
grant execute on function public.atom_wa_handoff(uuid,text,text,jsonb,text),public.atom_wa_handle_task(uuid,text,uuid) to service_role;
commit;
