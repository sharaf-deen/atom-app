begin;
do $$
declare t timestamptz:=now(); a text:='201000000099'; b text:='201000000098'; m text:='demo-atom'; 
begin
 if exists(select from public.prospects where phone_digits in (a,b)) then raise exception 'test data collision'; end if;
 assert public.atom_wa_web_inbound(m,a,'Test','one','text','Hi',t,null)='unattributed';
 assert public.atom_wa_web_inbound(m,a,'Test','one','text','Hi',t,'ref1')='saved';
 assert public.atom_wa_web_inbound(m,a,'Test','one','text','Hi',t,'ref1')='duplicate';
 assert public.atom_wa_web_inbound(m,b,'Test','two','text','Hi',t,'ref1')='used';
 assert public.atom_wa_web_inbound(m,a,'Test','three','text','Hi',t,null)='saved';
 assert (select count(*) from public.prospects where phone_digits=a)=1;
 assert (select count(*) from public.prospect_submissions where submitted_phone='+'||a)=2;
 assert not has_function_privilege('authenticated','public.atom_wa_web_inbound(text,text,text,text,text,text,timestamptz,text)','execute');
end $$;
select 'PASS' as result;
rollback;
