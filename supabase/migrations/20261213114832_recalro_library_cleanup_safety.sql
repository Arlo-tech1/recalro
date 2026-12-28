
-- Upload sessions expire before cleanup begins; user-supplied IDs/timestamps are disallowed.
revoke insert on public.recalro_library_documents from authenticated;
grant insert(user_id,subject_id,source_sha256,template_version,name,source_type,source_bytes,pdf_bytes,course_code,course_title,level,semester,academic_session,extracted_text,status) on public.recalro_library_documents to authenticated;
alter policy recalro_library_object_insert on storage.objects with check (
 bucket_id='recalro-library-private' and exists(select 1 from public.recalro_library_documents d where d.user_id=(select auth.uid()) and d.status='pending' and d.created_at>now()-interval '24 hours' and storage.objects.name=d.user_id::text||'/'||d.id::text||'.pdf')
);
create function recalro_private.verify_library_ready() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if old.status='ready' and new.status<>'ready' then raise exception 'Cannot reopen a completed upload'; end if;
 if new.status='ready' and old.status='pending' and not exists(select 1 from storage.objects o where o.bucket_id='recalro-library-private' and o.name=new.user_id::text||'/'||new.id::text||'.pdf' and o.metadata->>'size'=new.pdf_bytes::text) then
   raise exception 'Uploaded PDF has not been verified';
 end if;
 return new;
end; $$;
revoke all on function recalro_private.verify_library_ready() from public,anon,authenticated;
create trigger recalro_library_verify_ready before update of status on public.recalro_library_documents for each row execute function recalro_private.verify_library_ready();
-- Generate a random credential inside Vault; never expose it in a migration or response.
do $$ begin
 if not exists(select 1 from vault.secrets where name='recalro_library_cleanup_secret') then
   perform vault.create_secret(encode(extensions.gen_random_bytes(32),'hex'),'recalro_library_cleanup_secret','Daily private Library cleanup authorization');
 end if;
end $$;
grant usage on schema recalro_private to service_role;
create function recalro_private.library_cleanup_plan(p_secret text) returns jsonb language plpgsql security definer set search_path='' as $$
declare recovered integer; cleared integer; orphans jsonb;
begin
 if coalesce(auth.jwt()->>'role','')<>'service_role' or p_secret is null or length(p_secret)<>64 or not exists(select 1 from vault.decrypted_secrets s where s.name='recalro_library_cleanup_secret' and s.decrypted_secret=p_secret) then raise exception 'Forbidden' using errcode='42501'; end if;
 update public.recalro_library_documents d set status='ready'
 where d.status='pending' and d.created_at<now()-interval '24 hours'
 and exists(select 1 from storage.objects o where o.bucket_id='recalro-library-private' and o.name=d.user_id::text||'/'||d.id::text||'.pdf' and o.metadata->>'size'=d.pdf_bytes::text);
 get diagnostics recovered=row_count;
 delete from public.recalro_library_documents d where d.status='pending' and d.created_at<now()-interval '24 hours'
 and not exists(select 1 from storage.objects o where o.bucket_id='recalro-library-private' and o.name=d.user_id::text||'/'||d.id::text||'.pdf');
 get diagnostics cleared=row_count;
 select coalesce(jsonb_agg(name),'[]'::jsonb) into orphans from (
  select o.name from storage.objects o where o.bucket_id='recalro-library-private' and o.created_at<now()-interval '7 days'
  and o.name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.pdf$'
  and not exists(select 1 from public.recalro_library_documents d where o.name=d.user_id::text||'/'||d.id::text||'.pdf') order by o.created_at limit 100
 ) candidates;
 return jsonb_build_object('recovered',recovered,'cleared',cleared,'orphans',orphans);
end; $$;
revoke all on function recalro_private.library_cleanup_plan(text) from public,anon,authenticated;
grant execute on function recalro_private.library_cleanup_plan(text) to service_role;
create function public.recalro_library_cleanup_plan(p_secret text) returns jsonb language sql security invoker set search_path='' as $$ select recalro_private.library_cleanup_plan(p_secret); $$;
revoke all on function public.recalro_library_cleanup_plan(text) from public,anon,authenticated;
grant execute on function public.recalro_library_cleanup_plan(text) to service_role;

