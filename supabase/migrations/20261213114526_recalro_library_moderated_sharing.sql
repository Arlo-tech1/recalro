
alter policy recalro_library_object_insert on storage.objects with check (
 bucket_id = 'recalro-library-private' and exists (select 1 from public.recalro_library_documents d where d.user_id = (select auth.uid()) and d.status = 'pending' and storage.objects.name = d.user_id::text || '/' || d.id::text || '.pdf')
);
create table public.recalro_library_shares (
 document_id uuid primary key references public.recalro_library_documents(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,
 title text not null default '',
 course_code text not null default '',
 course_title text not null default '',
 academic_session text,
 semester smallint,
 level text,
 source_sha256 text not null default '',
 pdf_bytes integer not null default 0,
 status text not null default 'pending' check (status in ('pending','approved','rejected')),
 created_at timestamptz not null default now()
);
alter table public.recalro_library_shares enable row level security;
revoke all on public.recalro_library_shares from public, anon, authenticated;
grant select, delete on public.recalro_library_shares to authenticated;
grant insert(document_id,user_id) on public.recalro_library_shares to authenticated;
grant update(status) on public.recalro_library_shares to authenticated;
create unique index recalro_library_approved_hash on public.recalro_library_shares(source_sha256) where status='approved';
create or replace function public.recalro_library_share_metadata() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 select d.name,d.course_code,d.course_title,d.academic_session,d.semester,d.level,d.source_sha256,d.pdf_bytes
 into new.title,new.course_code,new.course_title,new.academic_session,new.semester,new.level,new.source_sha256,new.pdf_bytes
 from public.recalro_library_documents d where d.id=new.document_id and d.user_id=new.user_id and d.status='ready';
 if not found then raise exception 'Document is not ready or not owned'; end if;
 return new;
end; $$;
revoke execute on function public.recalro_library_share_metadata() from public,anon,authenticated;
create trigger recalro_library_share_metadata before insert on public.recalro_library_shares for each row execute function public.recalro_library_share_metadata();
create policy recalro_share_read on public.recalro_library_shares for select to authenticated using (status='approved' or user_id=(select auth.uid()) or coalesce((select auth.jwt())->'app_metadata'->>'recalro_library_admin','false')='true');
create policy recalro_share_submit on public.recalro_library_shares for insert to authenticated with check (user_id=(select auth.uid()) and status='pending' and exists(select 1 from public.recalro_library_documents d where d.id=document_id and d.user_id=(select auth.uid()) and d.status='ready'));
create policy recalro_share_review on public.recalro_library_shares for update to authenticated using (coalesce((select auth.jwt())->'app_metadata'->>'recalro_library_admin','false')='true') with check (coalesce((select auth.jwt())->'app_metadata'->>'recalro_library_admin','false')='true');
create policy recalro_share_withdraw on public.recalro_library_shares for delete to authenticated using (user_id=(select auth.uid()));
create policy recalro_library_shared_object_select on storage.objects for select to authenticated using (
 bucket_id='recalro-library-private' and exists(select 1 from public.recalro_library_shares s where storage.objects.name=s.user_id::text||'/'||s.document_id::text||'.pdf' and (s.status='approved' or coalesce((select auth.jwt())->'app_metadata'->>'recalro_library_admin','false')='true'))
);
create table public.recalro_library_bookmarks (
 user_id uuid not null references auth.users(id) on delete cascade,
 document_id uuid not null references public.recalro_library_shares(document_id) on delete cascade,
 created_at timestamptz not null default now(),
 primary key(user_id,document_id)
);
alter table public.recalro_library_bookmarks enable row level security;
revoke all on public.recalro_library_bookmarks from public,anon,authenticated;
grant select,insert,delete on public.recalro_library_bookmarks to authenticated;
create policy recalro_bookmark_read on public.recalro_library_bookmarks for select to authenticated using (user_id=(select auth.uid()));
create policy recalro_bookmark_add on public.recalro_library_bookmarks for insert to authenticated with check (user_id=(select auth.uid()) and exists(select 1 from public.recalro_library_shares s where s.document_id=recalro_library_bookmarks.document_id and s.status='approved'));
create policy recalro_bookmark_delete on public.recalro_library_bookmarks for delete to authenticated using (user_id=(select auth.uid()));

