create table recalro_private.ai_controls(feature text primary key check(feature in ('tutor','voice_session','speech','transcribe')), daily_limit integer not null check(daily_limit between 0 and 500));
insert into recalro_private.ai_controls values ('tutor',50),('voice_session',10),('speech',60),('transcribe',20);
create table recalro_private.ai_restrictions(user_id uuid primary key references auth.users on delete cascade,reason text not null check(length(reason) between 1 and 500),created_at timestamptz not null default now());
create table recalro_private.admin_audit(id bigint generated always as identity primary key,actor uuid, action text not null, target text not null, detail jsonb not null default '{}'::jsonb, created_at timestamptz not null default now());
create table recalro_private.announcements(id uuid primary key default gen_random_uuid(),title text not null check(length(title) between 1 and 150),body text not null check(length(body) between 1 and 2000),starts_at timestamptz not null default now(),ends_at timestamptz,archived boolean not null default false,created_at timestamptz not null default now(),check(ends_at is null or ends_at>starts_at));
create table recalro_private.support_tickets(id uuid primary key default gen_random_uuid(),user_id uuid not null references auth.users on delete cascade,category text not null check(category in ('support','bug','feature','privacy','appeal')),title text not null check(length(title) between 1 and 150),body text not null check(length(body) between 1 and 2000),status text not null default 'open' check(status in ('open','in_progress','resolved')),reply text not null default '' check(length(reply)<=2000),created_at timestamptz not null default now(),updated_at timestamptz not null default now());
create index on recalro_private.support_tickets(user_id,created_at desc);
create index on recalro_private.support_tickets(status,created_at desc);
create table recalro_private.academic_entries(id uuid primary key default gen_random_uuid(),course_code text not null check(length(course_code) between 2 and 30),course_title text not null check(length(course_title) between 1 and 180),programme text not null check(length(programme) between 1 and 180),level text not null check(length(level)<=20),semester text not null check(semester in ('First','Second','Not recorded')),source text not null check(length(source) between 1 and 300),published boolean not null default false,created_at timestamptz not null default now(),unique(course_code,programme,level,semester));
alter table recalro_private.ai_controls enable row level security;
alter table recalro_private.ai_restrictions enable row level security;
alter table recalro_private.admin_audit enable row level security;
alter table recalro_private.announcements enable row level security;
alter table recalro_private.support_tickets enable row level security;
alter table recalro_private.academic_entries enable row level security;
revoke all on recalro_private.ai_controls,recalro_private.ai_restrictions,recalro_private.admin_audit,recalro_private.announcements,recalro_private.support_tickets,recalro_private.academic_entries from public,anon,authenticated;
create function recalro_private.audit_event(p_action text,p_target text,p_detail jsonb default '{}'::jsonb) returns void language sql security definer set search_path='' as $$insert into recalro_private.admin_audit(actor,action,target,detail) values(auth.uid(),p_action,p_target,p_detail)$$;
revoke all on function recalro_private.audit_event(text,text,jsonb) from public,anon,authenticated;
create function recalro_private.audit_moderation() returns trigger language plpgsql security definer set search_path='' as $$begin if old.status is distinct from new.status then perform recalro_private.audit_event(tg_table_name,new.document_id::text,jsonb_build_object('from',old.status,'to',new.status)); end if; return new; end$$;
revoke all on function recalro_private.audit_moderation() from public,anon,authenticated;
create trigger admin_audit_share after update of status on public.recalro_library_shares for each row execute function recalro_private.audit_moderation();
create trigger admin_audit_report after update of status on public.recalro_library_reports for each row execute function recalro_private.audit_moderation();
create or replace function public.consume_ai_daily_quota(p_feature text) returns table(allowed boolean,remaining integer,daily_limit integer) language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); lim integer; cnt integer; day date:=timezone('utc',now())::date;
begin
 if u is null then raise exception 'Authentication required';end if;
 select c.daily_limit into lim from recalro_private.ai_controls c where c.feature=p_feature;
 if lim is null then raise exception 'Unsupported AI feature';end if;
 if lim=0 or exists(select 1 from recalro_private.ai_restrictions r where r.user_id=u) then return query select false,0,lim;return;end if;
 insert into public.recalro_ai_daily_usage(user_id,usage_date,feature,request_count) values(u,day,p_feature,1)
 on conflict(user_id,usage_date,feature) do update set request_count=greatest(public.recalro_ai_daily_usage.request_count,least(public.recalro_ai_daily_usage.request_count+1,lim+1))
 returning request_count into cnt;
 return query select cnt<=lim,greatest(lim-cnt,0),lim;
end$$;
revoke all on function public.consume_ai_daily_quota(text) from public,anon;
grant execute on function public.consume_ai_daily_quota(text) to authenticated;
create function recalro_private.ops_admin(p_action text,p_data jsonb default '{}'::jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare result jsonb; target uuid; reason text; feat text; lim integer; off integer:=greatest(0,least(coalesce((p_data->>'offset')::integer,0),100000)); 
begin
 perform recalro_private.require_admin();
 case p_action
 when 'controls' then return jsonb_build_object('quotas',(select coalesce(jsonb_agg(to_jsonb(q) order by q.feature),'[]'::jsonb) from recalro_private.ai_controls q),'restrictions',(select coalesce(jsonb_agg(to_jsonb(q)),'[]'::jsonb) from (select r.user_id,r.reason,r.created_at,p.display_name,p.username from recalro_private.ai_restrictions r left join public.profiles p on p.id=r.user_id order by r.created_at desc limit 100) q));
 when 'quota' then
  feat:=p_data->>'feature'; lim:=(p_data->>'limit')::integer;
  update recalro_private.ai_controls set daily_limit=lim where feature=feat;
  if not found then raise exception 'Unsupported feature';end if;
  perform recalro_private.audit_event('ai_quota',feat,jsonb_build_object('limit',lim));
 when 'restrict','restore' then
  target:=(p_data->>'user_id')::uuid;
  if target=auth.uid() or exists(select 1 from auth.users u where u.id=target and u.raw_app_meta_data->>'recalro_library_admin'='true') then raise exception 'Cannot restrict an administrator';end if;
  if p_action='restrict' then insert into recalro_private.ai_restrictions(user_id,reason) values(target,trim(p_data->>'reason')) on conflict(user_id) do update set reason=excluded.reason;else delete from recalro_private.ai_restrictions where user_id=target;end if;
  perform recalro_private.audit_event('ai_'||p_action,target::text);
 when 'announcements' then return coalesce((select jsonb_agg(to_jsonb(q)) from (select * from recalro_private.announcements order by created_at desc limit 25 offset off) q),'[]'::jsonb);
 when 'announce' then
  insert into recalro_private.announcements(title,body,starts_at,ends_at) values(trim(p_data->>'title'),trim(p_data->>'body'),coalesce((p_data->>'starts_at')::timestamptz,now()),(p_data->>'ends_at')::timestamptz) returning id into target;
  perform recalro_private.audit_event('announcement_create',target::text);
 when 'archive_announcement' then
  target:=(p_data->>'id')::uuid;update recalro_private.announcements set archived=true where id=target;if not found then raise exception 'Announcement not found';end if;
  perform recalro_private.audit_event('announcement_archive',target::text);
 when 'tickets' then return coalesce((select jsonb_agg(to_jsonb(q)) from (select t.id,t.category,t.title,t.body,t.status,t.reply,t.created_at,t.updated_at,p.display_name,p.username from recalro_private.support_tickets t left join public.profiles p on p.id=t.user_id order by (t.status='open') desc,t.created_at desc limit 25 offset off) q),'[]'::jsonb);
 when 'reply' then
  target:=(p_data->>'id')::uuid;update recalro_private.support_tickets set reply=coalesce(p_data->>'reply',''),status=p_data->>'status',updated_at=now() where id=target;if not found then raise exception 'Ticket not found';end if;
  perform recalro_private.audit_event('ticket_update',target::text,jsonb_build_object('status',p_data->>'status'));
 when 'academic' then return coalesce((select jsonb_agg(to_jsonb(q)) from (select * from recalro_private.academic_entries order by created_at desc limit 25 offset off) q),'[]'::jsonb);
 when 'add_course' then
  insert into recalro_private.academic_entries(course_code,course_title,programme,level,semester,source) values(upper(trim(p_data->>'course_code')),trim(p_data->>'course_title'),trim(p_data->>'programme'),coalesce(p_data->>'level',''),p_data->>'semester',trim(p_data->>'source')) returning id into target;
  perform recalro_private.audit_event('course_draft',target::text);
 when 'publish_course','unpublish_course' then
  target:=(p_data->>'id')::uuid;update recalro_private.academic_entries set published=p_action='publish_course' where id=target;if not found then raise exception 'Course not found';end if;perform recalro_private.audit_event(p_action,target::text);
 when 'audit' then return coalesce((select jsonb_agg(to_jsonb(q)) from (select a.id,a.action,a.target,a.detail,a.created_at,coalesce(p.display_name,p.username,'Administrator') actor_name from recalro_private.admin_audit a left join public.profiles p on p.id=a.actor order by a.id desc limit 25 offset off) q),'[]'::jsonb);
 else raise exception 'Unknown admin operation';
 end case;
 return jsonb_build_object('ok',true);
end$$;
create function recalro_private.ops_student(p_action text,p_data jsonb default '{}'::jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); target uuid;
begin
 if u is null then raise exception 'Sign in required' using errcode='42501';end if;
 case p_action
 when 'announcements' then return coalesce((select jsonb_agg(to_jsonb(q)) from (select id,title,body,starts_at,ends_at from recalro_private.announcements where not archived and starts_at<=now() and (ends_at is null or ends_at>now()) order by starts_at desc limit 25) q),'[]'::jsonb);
 when 'tickets' then return coalesce((select jsonb_agg(to_jsonb(q)) from (select id,category,title,body,status,reply,created_at,updated_at from recalro_private.support_tickets where user_id=u order by created_at desc limit 50) q),'[]'::jsonb);
 when 'ticket' then
  if (select count(*) from recalro_private.support_tickets where user_id=u and created_at>now()-interval '1 day')>=5 then raise exception 'Daily ticket limit reached';end if;
  insert into recalro_private.support_tickets(user_id,category,title,body) values(u,p_data->>'category',trim(p_data->>'title'),trim(p_data->>'body')) returning id into target;return jsonb_build_object('id',target);
 when 'courses' then return coalesce((select jsonb_agg(jsonb_build_object('Course code',course_code,'Course title',course_title,'Programme',programme,'Level',level,'Semester',semester,'Source session or date',source)) from recalro_private.academic_entries where published),'[]'::jsonb);
 else raise exception 'Unknown student operation';
 end case;
end$$;
create function public.recalro_ops_admin(p_action text,p_data jsonb default '{}'::jsonb) returns jsonb language sql security invoker set search_path='' as $$select recalro_private.ops_admin(p_action,p_data)$$;
create function public.recalro_ops_student(p_action text,p_data jsonb default '{}'::jsonb) returns jsonb language sql security invoker set search_path='' as $$select recalro_private.ops_student(p_action,p_data)$$;
revoke all on function recalro_private.ops_admin(text,jsonb),recalro_private.ops_student(text,jsonb),public.recalro_ops_admin(text,jsonb),public.recalro_ops_student(text,jsonb) from public,anon,authenticated;
grant execute on function recalro_private.ops_admin(text,jsonb),recalro_private.ops_student(text,jsonb),public.recalro_ops_admin(text,jsonb),public.recalro_ops_student(text,jsonb) to authenticated;