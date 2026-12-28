
create schema if not exists recalro_private;
revoke all on schema recalro_private from public,anon;
grant usage on schema recalro_private to authenticated;
create function recalro_private.library_storage_stats() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
 if auth.uid() is null or coalesce(auth.jwt()->'app_metadata'->>'recalro_library_admin','false')<>'true' then raise exception 'Library moderator access required' using errcode='42501'; end if;
 select jsonb_build_object(
 'documents',count(*) filter(where status='ready'),
 'pending',count(*) filter(where status='pending'),
 'source_bytes',coalesce(sum(source_bytes) filter(where status='ready'),0),
 'pdf_bytes',coalesce(sum(pdf_bytes) filter(where status='ready'),0),
 'unique_hashes',count(distinct source_sha256) filter(where status='ready'),
 'approved', (select count(*) from public.recalro_library_shares where status='approved'),
 'actual_object_bytes',(select coalesce(sum(case when metadata->>'size' ~ '^[0-9]+$' then (metadata->>'size')::numeric else 0 end),0) from storage.objects where bucket_id='recalro-library-private'),
 'orphan_objects',(select count(*) from storage.objects o where o.bucket_id='recalro-library-private' and not exists(select 1 from public.recalro_library_documents d where o.name=d.user_id::text||'/'||d.id::text||'.pdf'))
 ) into result from public.recalro_library_documents;
 return result;
end; $$;
revoke all on function recalro_private.library_storage_stats() from public,anon;
grant execute on function recalro_private.library_storage_stats() to authenticated;
create function public.recalro_library_storage_stats() returns jsonb language sql stable security invoker set search_path='' as $$ select recalro_private.library_storage_stats(); $$;
revoke all on function public.recalro_library_storage_stats() from public,anon;
grant execute on function public.recalro_library_storage_stats() to authenticated;
create index recalro_library_documents_user_status_idx on public.recalro_library_documents(user_id,status,created_at);
create index recalro_library_shares_user_idx on public.recalro_library_shares(user_id);
create index recalro_library_bookmarks_document_idx on public.recalro_library_bookmarks(document_id);

