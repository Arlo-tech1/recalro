create table public.recalro_library_documents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  subject_id text not null check (length(subject_id) between 1 and 150),
  source_sha256 text not null check (source_sha256 ~ '^[0-9a-f]{64}$'),
  template_version integer not null default 1 check (template_version > 0),
  name text not null check (length(name) between 1 and 255),
  source_type text not null default '' check (length(source_type) <= 150),
  source_bytes integer not null check (source_bytes between 1 and 26214400),
  pdf_bytes integer not null check (pdf_bytes between 1 and 26214400),
  course_code text not null default '' check (length(course_code) <= 100),
  course_title text not null default '' check (length(course_title) <= 250),
  level text check (length(level) <= 20),
  semester smallint check (semester in (1,2)),
  academic_session text check (length(academic_session) <= 40),
  extracted_text text check (octet_length(extracted_text) <= 307200),
  status text not null default 'pending' check (status in ('pending','ready')),
  created_at timestamptz not null default now(),
  unique (user_id, subject_id, source_sha256, template_version)
);
alter table public.recalro_library_documents enable row level security;
revoke all on public.recalro_library_documents from public, anon, authenticated;
grant select, insert, delete on public.recalro_library_documents to authenticated;
grant update (status) on public.recalro_library_documents to authenticated;
create policy recalro_library_select on public.recalro_library_documents for select to authenticated using ((select auth.uid()) = user_id);
create policy recalro_library_insert on public.recalro_library_documents for insert to authenticated with check ((select auth.uid()) = user_id and status = 'pending');
create policy recalro_library_update on public.recalro_library_documents for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy recalro_library_delete on public.recalro_library_documents for delete to authenticated using ((select auth.uid()) = user_id);
insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types) values ('recalro-library-private','recalro-library-private',false,26214400,array['application/pdf']);
create policy recalro_library_object_insert on storage.objects for insert to authenticated with check (
 bucket_id = 'recalro-library-private' and exists (select 1 from public.recalro_library_documents d where d.user_id = (select auth.uid()) and d.status = 'pending' and name = d.user_id::text || '/' || d.id::text || '.pdf')
);
create policy recalro_library_object_select on storage.objects for select to authenticated using (
 bucket_id = 'recalro-library-private' and (storage.foldername(name))[1] = (select auth.uid())::text
);
create policy recalro_library_object_delete on storage.objects for delete to authenticated using (
 bucket_id = 'recalro-library-private' and (storage.foldername(name))[1] = (select auth.uid())::text
);
