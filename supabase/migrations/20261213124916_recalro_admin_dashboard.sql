create table public.recalro_library_reports (
 id uuid primary key default gen_random_uuid(),
 document_id uuid not null,
 reporter_id uuid not null references auth.users(id) on delete cascade,
 reason text not null check (reason in ('accuracy','copyright','privacy','other')),
 details text not null default '' check (char_length(details)<=500),
 status text not null default 'open' check (status in ('open','resolved','dismissed')),
 created_at timestamptz not null default now(),
 reviewed_at timestamptz,
 reviewed_by uuid references auth.users(id) on delete set null,
 unique(document_id,reporter_id)
);
alter table public.recalro_library_reports enable row level security;
revoke all on public.recalro_library_reports from public,anon,authenticated;
create index recalro_library_reports_status_idx on public.recalro_library_reports(status,created_at);
create or replace function recalro_private.require_admin() returns void language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or not exists(select 1 from auth.users u where u.id=auth.uid() and u.raw_app_meta_data->>'recalro_library_admin'='true') then raise exception 'Administrator access required' using errcode='42501'; end if;
end $$;
revoke all on function recalro_private.require_admin() from public,anon,authenticated;
create function recalro_private.admin_overview() returns jsonb language plpgsql security definer set search_path='' as $$
declare result jsonb;
begin
 perform recalro_private.require_admin();
 select jsonb_build_object(
 'students',(select count(*) from auth.users),
 'new_students_7d',(select count(*) from auth.users where created_at>=now()-interval '7 days'),
 'signins_7d',(select count(*) from auth.users where last_sign_in_at>=now()-interval '7 days'),
 'requests_today',(select coalesce(sum(request_count),0) from public.recalro_ai_daily_usage where usage_date=(now() at time zone 'UTC')::date),
 'requests_7d',(select coalesce(sum(request_count),0) from public.recalro_ai_daily_usage where usage_date>=(now() at time zone 'UTC')::date-6),
 'usage_by_feature',(select coalesce(jsonb_agg(to_jsonb(q)),'[]'::jsonb) from (select feature,sum(request_count) as requests from public.recalro_ai_daily_usage where usage_date>=(now() at time zone 'UTC')::date-6 group by feature order by requests desc) q),
 'provider_groups',(select coalesce(jsonb_agg(to_jsonb(q)),'[]'::jsonb) from (select provider_slot,count(*) as students from public.recalro_ai_provider_groups group by provider_slot order by provider_slot) q),
 'pending_shares',(select count(*) from public.recalro_library_shares where status='pending'),
 'open_reports',(select count(*) from public.recalro_library_reports where status='open'),
 'storage_bytes',(select coalesce(sum(case when metadata->>'size' ~ '^[0-9]+$' then (metadata->>'size')::bigint else 0 end),0) from storage.objects where bucket_id='recalro-library-private'),
 'ready_documents',(select count(*) from public.recalro_library_documents where status='ready'),
 'pending_documents',(select count(*) from public.recalro_library_documents where status='pending'),
 'orphan_objects',(select count(*) from storage.objects o where o.bucket_id='recalro-library-private' and not exists(select 1 from public.recalro_library_documents d where o.name=d.user_id::text||'/'||d.id::text||'.pdf')),
 'database_checked_at',now()
 ) into result;
 return result;
end $$;
create function recalro_private.admin_students(p_search text,p_offset integer) returns jsonb language plpgsql security definer set search_path='' as $$
begin
 perform recalro_private.require_admin();
 return coalesce((select jsonb_agg(to_jsonb(q)) from (select u.id,p.display_name,p.username,u.created_at,u.last_sign_in_at, (u.raw_app_meta_data->>'recalro_library_admin'='true') is_admin, g.provider_slot,coalesce((select sum(a.request_count) from public.recalro_ai_daily_usage a where a.user_id=u.id and a.usage_date>=(now() at time zone 'UTC')::date-6),0) requests_7d from auth.users u left join public.profiles p on p.id=u.id left join public.recalro_ai_provider_groups g on g.user_id=u.id where coalesce(p.display_name,'') ilike '%'||left(coalesce(p_search,''),80)||'%' or coalesce(p.username,'') ilike '%'||left(coalesce(p_search,''),80)||'%' order by u.created_at desc,u.id limit 25 offset greatest(0,least(coalesce(p_offset,0),100000))) q),'[]'::jsonb);
end $$;
create function recalro_private.submit_report(p_document_id uuid,p_reason text,p_details text) returns uuid language plpgsql security definer set search_path='' as $$
declare rid uuid;
begin
 if auth.uid() is null then raise exception 'Sign in required' using errcode='42501'; end if;
 if not exists(select 1 from public.recalro_library_shares s where s.document_id=p_document_id and s.status='approved') then raise exception 'Resource unavailable' using errcode='42501'; end if;
 if (select count(*) from public.recalro_library_reports where reporter_id=auth.uid() and created_at>now()-interval '1 day')>=10 then raise exception 'Daily report limit reached'; end if;
 insert into public.recalro_library_reports(document_id,reporter_id,reason,details) values(p_document_id,auth.uid(),p_reason,coalesce(p_details,'')) on conflict(document_id,reporter_id) do nothing returning id into rid;
 if rid is null then raise exception 'You have already reported this resource'; end if;
 return rid;
end $$;
create function recalro_private.admin_reports(p_offset integer) returns jsonb language plpgsql security definer set search_path='' as $$
begin
 perform recalro_private.require_admin();
 return coalesce((select jsonb_agg(to_jsonb(q)) from (select r.id,r.document_id,r.reason,r.details,r.status,r.created_at,r.reviewed_at,s.title,s.course_code,s.status as resource_status from public.recalro_library_reports r left join public.recalro_library_shares s on s.document_id=r.document_id order by (r.status='open') desc,r.created_at desc,r.id limit 25 offset greatest(0,least(coalesce(p_offset,0),100000))) q),'[]'::jsonb);
end $$;
create function recalro_private.admin_review_report(p_id uuid,p_decision text) returns boolean language plpgsql security definer set search_path='' as $$
declare doc uuid;
begin
 perform recalro_private.require_admin();
 if p_decision not in ('dismissed','resolved','remove') then raise exception 'Invalid decision'; end if;
 select document_id into doc from public.recalro_library_reports where id=p_id and status='open' for update;
 if not found then raise exception 'Report already reviewed or missing'; end if;
 if p_decision='remove' then update public.recalro_library_shares set status='rejected' where document_id=doc and status='approved'; end if;
 update public.recalro_library_reports set status=case when p_decision='remove' then 'resolved' else p_decision end,reviewed_at=now(),reviewed_by=auth.uid() where id=p_id;
 return true;
end $$;
create function public.recalro_admin_overview() returns jsonb language sql security invoker set search_path='' as $$select recalro_private.admin_overview()$$;
create function public.recalro_admin_students(p_search text default '',p_offset integer default 0) returns jsonb language sql security invoker set search_path='' as $$select recalro_private.admin_students(p_search,p_offset)$$;
create function public.recalro_submit_report(p_document_id uuid,p_reason text,p_details text default '') returns uuid language sql security invoker set search_path='' as $$select recalro_private.submit_report(p_document_id,p_reason,p_details)$$;
create function public.recalro_admin_reports(p_offset integer default 0) returns jsonb language sql security invoker set search_path='' as $$select recalro_private.admin_reports(p_offset)$$;
create function public.recalro_admin_review_report(p_id uuid,p_decision text) returns boolean language sql security invoker set search_path='' as $$select recalro_private.admin_review_report(p_id,p_decision)$$;
revoke all on function recalro_private.admin_overview(),recalro_private.admin_students(text,integer),recalro_private.submit_report(uuid,text,text),recalro_private.admin_reports(integer),recalro_private.admin_review_report(uuid,text),public.recalro_admin_overview(),public.recalro_admin_students(text,integer),public.recalro_submit_report(uuid,text,text),public.recalro_admin_reports(integer),public.recalro_admin_review_report(uuid,text) from public,anon,authenticated;
grant usage on schema recalro_private to authenticated;
grant execute on function recalro_private.admin_overview(),recalro_private.admin_students(text,integer),recalro_private.submit_report(uuid,text,text),recalro_private.admin_reports(integer),recalro_private.admin_review_report(uuid,text),public.recalro_admin_overview(),public.recalro_admin_students(text,integer),public.recalro_submit_report(uuid,text,text),public.recalro_admin_reports(integer),public.recalro_admin_review_report(uuid,text) to authenticated;