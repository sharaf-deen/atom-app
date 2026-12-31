begin;
create table public.crm_wa_menu_settings(
 phone_number_id text primary key, enabled boolean not null default false,
 labels jsonb not null default '{}'
);
alter table public.crm_wa_menu_settings enable row level security;
revoke all on public.crm_wa_menu_settings from public,anon,authenticated;
grant select,insert,update on public.crm_wa_menu_settings to service_role;
alter table public.crm_whatsapp_conversations
 add column menu_mode text not null default 'inherit' check(menu_mode in ('inherit','test','paused')),
 add column menu_profile jsonb not null default '{}';
alter table public.crm_whatsapp_messages add column menu_options jsonb;

-- Recheck the latest turn and switches under lock before reserving one response per inbound.
create function public.atom_wa_menu_reserve(p_input uuid,p_parent text,p_choice text,p_profile jsonb,p_body text,p_options jsonb)
returns uuid language plpgsql security invoker set search_path='' as $$
declare
 c public.crm_whatsapp_conversations%rowtype;
 m public.crm_whatsapp_messages%rowtype;
 prior public.crm_whatsapp_messages%rowtype;
 rid uuid;
begin
 select * into m from public.crm_whatsapp_messages where id=p_input and direction='inbound';
 if not found or m.occurred_at<now()-interval '15 minutes' or m.occurred_at>now()+interval '1 minute' then return null; end if;
 select * into c from public.crm_whatsapp_conversations where id=m.conversation_id and website_at is not null for update;
 if not found or c.menu_mode='paused' or c.last_inbound_at<>m.occurred_at then return null; end if;
 if c.menu_mode<>'test' and not exists(select from public.crm_wa_menu_settings where phone_number_id=c.phone_number_id and enabled) then return null; end if;
 if (select id from public.crm_whatsapp_messages where conversation_id=c.id order by created_at desc,id desc limit 1)<>m.id then return null; end if;
 select * into prior from public.crm_whatsapp_messages where conversation_id=c.id and id<>m.id order by created_at desc,id desc limit 1;
 if p_choice='start' then
   if prior.id is not null then return null; end if;
 elsif p_choice='menu' then
   if m.message_type<>'text' or lower(trim(m.body)) not in ('menu','menu principal','القائمة','منيو') then return null; end if;
 elsif prior.direction is distinct from 'outbound' or prior.provider_message_id is distinct from p_parent or p_parent is null
   or prior.status in ('failed','sending') or not coalesce(prior.menu_options ? p_choice,false) or m.message_type<>'interactive' then return null;
 end if;
 if p_choice in ('team','request') then
   update public.crm_whatsapp_conversations set menu_mode='paused',menu_profile=p_profile where id=c.id;
   return null;
 end if;
 insert into public.crm_whatsapp_messages(conversation_id,client_request_id,direction,status,message_type,body,menu_options)
 values(c.id,m.id,'outbound','sending','interactive',p_body,p_options) on conflict(client_request_id) do nothing returning id into rid;
 if rid is not null then
   update public.crm_whatsapp_conversations set menu_profile=p_profile,last_message_at=greatest(last_message_at,now()) where id=c.id;
 end if;
 return rid;
end $$;
revoke all on function public.atom_wa_menu_reserve(uuid,text,text,jsonb,text,jsonb) from public,anon,authenticated;
grant execute on function public.atom_wa_menu_reserve(uuid,text,text,jsonb,text,jsonb) to service_role;
commit;
