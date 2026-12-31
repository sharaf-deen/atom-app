begin;
set local plpgsql.check_asserts = on;
do $$
declare t timestamptz:=now()-interval '90 days'; cid uuid; pid uuid; a text:='201000000099'; b text:='201000000098'; m text:='demo-atom'; 
begin
 if exists(select from public.prospects where phone_digits in (a,b)) then raise exception 'test data collision'; end if;
 assert public.atom_wa_web_inbound(m,a,'Test','one','text','Hi',t,null)='unattributed';
 assert public.atom_wa_web_inbound(m,a,'Test','one','text','Hi',t,'ref1')='saved';
 assert public.atom_wa_web_inbound(m,a,'Test','one','text','Hi',t,'ref1')='duplicate';
 assert public.atom_wa_web_inbound(m,b,'Test','two','text','Hi',t,'ref1')='used';
 assert public.atom_wa_web_inbound(m,a,'Test','three','text','Hi',t,null)='saved';
 select id,prospect_id into strict cid,pid from public.crm_whatsapp_conversations where phone_number_id=m and wa_id=a;
 assert pid is not null;
 assert public.atom_wa_web_inbound(m,a,'Test','four','text','Price?',now(),null)='saved';
 assert public.atom_wa_web_inbound(m,a,'Test','four','text','Price?',now(),null)='duplicate';
 assert public.atom_wa_web_inbound(m,a,'Test','five','text','Later',t+interval '4 days',null)='saved';
 assert public.atom_wa_web_inbound(m,a,'Test','six','text','Old',t-interval '1 hour',null)='older';
 assert public.atom_wa_web_inbound(m||'-other',a,'Test','seven','text','Hi',now(),null)='unattributed';
 assert public.atom_wa_web_inbound(m,b,'Test','eight','text','Hi',now(),null)='unattributed';
 assert public.atom_wa_web_inbound(m,a,'Test','nine','text','New link',now(),'ref2')='saved';
 assert public.atom_wa_web_inbound(m,b,'Test','ten','text','Replay',now(),'ref2')='used';
 assert exists(select from public.crm_whatsapp_conversations where id=cid and prospect_id=pid and website_at=t and last_inbound_at=now() and last_message_at=now());
 assert (select count(*) from public.crm_whatsapp_messages where conversation_id=cid)=5;
 assert (select count(*) from public.prospects where phone_digits=a)=1;
 assert (select count(*) from public.prospect_submissions where submitted_phone='+'||a and prospect_id=pid)=5;
 assert not has_function_privilege('authenticated','public.atom_wa_web_inbound(text,text,text,text,text,text,timestamptz,text)','execute');
end $$;
select 'PASS' as result;
rollback;
