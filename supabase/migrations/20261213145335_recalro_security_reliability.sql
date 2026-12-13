-- Current database authority, not a cached JWT role, governs Library moderation.
create function recalro_private.is_current_admin() returns boolean language sql stable security definer set search_path='' as $$select auth.uid() is not null and exists(select 1 from auth.users u where u.id=auth.uid() and u.raw_app_meta_data->>'recalro_library_admin'='true')$$;
revoke all on function recalro_private.is_current_admin() from public,anon,authenticated;
grant execute on function recalro_private.is_current_admin() to authenticated;
alter policy recalro_share_read on public.recalro_library_shares to authenticated using(status='approved' or user_id=(select auth.uid()) or (select recalro_private.is_current_admin()));
alter policy recalro_share_review on public.recalro_library_shares to authenticated using((select recalro_private.is_current_admin())) with check((select recalro_private.is_current_admin()));
alter policy recalro_library_shared_object_select on storage.objects to authenticated using(bucket_id='recalro-library-private' and exists(select 1 from public.recalro_library_shares s where objects.name=s.user_id::text||'/'||s.document_id::text||'.pdf' and (s.status='approved' or (select recalro_private.is_current_admin()))));
revoke execute on function public.create_profile_on_signup() from public,anon,authenticated;
create index if not exists recalro_reports_reporter_idx on public.recalro_library_reports(reporter_id);
create index if not exists recalro_reports_reviewer_idx on public.recalro_library_reports(reviewed_by);
-- Reserve 100 MiB per student before uploading. Serialize reservations per owner.
create function recalro_private.reserve_library_space() returns trigger language plpgsql security definer set search_path='' as $$
declare reserved bigint; lim bigint:=104857600;
begin
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(new.user_id::text, 731));
 select coalesce(sum(pdf_bytes),0) into reserved from public.recalro_library_documents where user_id=new.user_id;
 if reserved+new.pdf_bytes>lim then raise exception 'Your Library storage limit is 100 MiB. Remove unused documents before uploading.' using errcode='23514';end if;
 return new;
end$$;
revoke all on function recalro_private.reserve_library_space() from public,anon,authenticated;
create trigger reserve_library_space before insert on public.recalro_library_documents for each row execute function recalro_private.reserve_library_space();
-- Keep server timestamps authoritative for optimistic concurrency.
create function recalro_private.stamp_state_version() returns trigger language plpgsql set search_path='' as $$begin new.updated_at=pg_catalog.clock_timestamp();return new;end$$;
revoke all on function recalro_private.stamp_state_version() from public,anon,authenticated;
create trigger state_server_version before insert or update on public.user_app_state for each row execute function recalro_private.stamp_state_version();
-- Non-destructive account-deletion request. A staff member must complete deletion via the Auth Admin API and Storage API.
-- Existing support workflow captures requests without giving browser clients administrative credentials.
