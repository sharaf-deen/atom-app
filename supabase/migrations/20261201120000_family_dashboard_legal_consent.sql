-- Family-dashboard consent for existing children, including manual registrations.
create function public.atom_record_family_dashboard_consent(
  p_family_id uuid, p_guardian_id uuid, p_child_id uuid, p_versions uuid[],
  p_signer text, p_user_agent text
) returns integer language plpgsql security definer set search_path = '' as $$
declare
  guardian public.family_guardians%rowtype;
  decision text;
  dob date;
  today date := (now() at time zone 'Africa/Cairo')::date;
  required_ids uuid[];
begin
  if auth.role() is distinct from 'service_role' or p_child_id = p_guardian_id then
    raise exception 'FORBIDDEN';
  end if;
  -- Same lock as the guardian-authority review trigger.
  perform pg_advisory_xact_lock(hashtextextended(
    p_family_id::text || ':' || p_guardian_id::text || ':' || p_child_id::text, 0));
  select * into guardian from public.family_guardians
    where family_id=p_family_id and auth_user_id=p_guardian_id for share;
  if not found or guardian.relationship not in ('parent','mother','father','guardian','legal_guardian') then
    raise exception 'FORBIDDEN';
  end if;
  select p.date_of_birth into dob from public.profiles p
    join public.family_members m on m.member_id=p.user_id
    where m.family_id=p_family_id and p.user_id=p_child_id and p.role='member'
    for share of p,m;
  if dob is null or dob > today or extract(year from age(today,dob)) >= 18 then
    raise exception 'FORBIDDEN';
  end if;
  select r.decision into decision from public.atom_guardian_authority_reviews r
    where r.family_id=p_family_id and r.guardian_auth_user_id=p_guardian_id and r.member_user_id=p_child_id
    order by r.reviewed_at desc,r.id desc limit 1;
  if decision is distinct from 'verified' then raise exception 'REVIEW_REQUIRED'; end if;
  if length(trim(coalesce(p_signer,''))) < 2 or lower(trim(p_signer)) <>
    lower(trim(concat_ws(' ',guardian.first_name,guardian.last_name))) then
    raise exception 'SIGNER_MISMATCH';
  end if;
  -- Include previous acceptances when validating a partially completed dossier.
  select array_agg(d.id) into required_ids from public.legal_document_versions d
    where d.status='active' and d.is_required and
    (d.id=any(p_versions) or exists(select 1 from public.member_legal_acceptances a
      where a.member_user_id=p_child_id and a.document_version_id=d.id));
  if coalesce(cardinality(p_versions),0)=0 or required_ids is null or not (p_versions <@ required_ids) then
    raise exception 'DOCUMENTS_CHANGED';
  end if;
  return public.record_member_legal_acceptances_v1(p_child_id,required_ids,trim(p_signer),
    case when guardian.relationship in ('guardian','legal_guardian') then 'legal_guardian' else 'parent' end,
    guardian.relationship,p_guardian_id,'profile_reaccept',p_user_agent,null);
end;
$$;
revoke all on function public.atom_record_family_dashboard_consent(uuid,uuid,uuid,uuid[],text,text) from public,anon,authenticated;
grant execute on function public.atom_record_family_dashboard_consent(uuid,uuid,uuid,uuid[],text,text) to service_role;
