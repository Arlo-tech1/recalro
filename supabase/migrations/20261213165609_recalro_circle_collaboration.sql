alter table recalro_private.study_circles add column category text not null default 'private' check(category in ('private','department','course')),add column institution text not null default '' check(length(institution)<=120),add column department text not null default '' check(length(department)<=120),add column course_code text not null default '' check(length(course_code)<=30),add column level text not null default '' check(length(level)<=20),add column discoverable boolean not null default false;
alter table recalro_private.study_circle_members add column moderator boolean not null default false;
create table recalro_private.circle_items(id uuid primary key default gen_random_uuid(),circle_id uuid not null references recalro_private.study_circles on delete cascade,author_id uuid not null references auth.users on delete cascade,author_alias text not null,kind text not null check(kind in ('discussion','announcement','resource','flashcard','session','poll')),title text not null check(length(title) between 1 and 180),body text not null default '' check(length(body)<=2000),document_id uuid references public.recalro_library_shares(document_id) on delete cascade,starts_at timestamptz,options jsonb,hidden boolean not null default false,created_at timestamptz not null default now(),check((kind='resource')=(document_id is not null)),check((kind='session')=(starts_at is not null)),check((kind='poll')=(options is not null)));
create index on recalro_private.circle_items(circle_id,kind,created_at desc);
create index on recalro_private.circle_items(author_id,created_at desc);
create unique index circle_resource_unique on recalro_private.circle_items(circle_id,document_id) where kind='resource' and not hidden;
create table recalro_private.circle_replies(id uuid primary key default gen_random_uuid(),item_id uuid not null references recalro_private.circle_items on delete cascade,author_id uuid not null references auth.users on delete cascade,author_alias text not null,body text not null check(length(body) between 1 and 2000),hidden boolean not null default false,created_at timestamptz not null default now());
create index on recalro_private.circle_replies(item_id,created_at);
create index on recalro_private.circle_replies(author_id,created_at);
create table recalro_private.circle_votes(item_id uuid not null references recalro_private.circle_items on delete cascade,user_id uuid not null references auth.users on delete cascade,choice int not null check(choice between 0 and 3),primary key(item_id,user_id));
create table recalro_private.circle_reports(id uuid primary key default gen_random_uuid(),item_id uuid not null references recalro_private.circle_items on delete cascade,reply_id uuid references recalro_private.circle_replies on delete cascade,reporter_id uuid not null references auth.users on delete cascade,reason text not null check(length(reason) between 1 and 500),status text not null default 'open' check(status in ('open','resolved','dismissed')),created_at timestamptz not null default now());
create unique index circle_report_once on recalro_private.circle_reports(item_id,reporter_id,coalesce(reply_id,'00000000-0000-0000-0000-000000000000'::uuid));
create index on recalro_private.circle_reports(status,created_at);
alter table recalro_private.circle_items enable row level security;
alter table recalro_private.circle_replies enable row level security;
alter table recalro_private.circle_votes enable row level security;
alter table recalro_private.circle_reports enable row level security;
revoke all on recalro_private.circle_items,recalro_private.circle_replies,recalro_private.circle_votes,recalro_private.circle_reports from public,anon,authenticated;
create function recalro_private.circle_collab(p_action text,p_data jsonb default '{}'::jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); g recalro_private.study_circles%rowtype;m recalro_private.study_circle_members%rowtype;it recalro_private.circle_items%rowtype;rid uuid;gid uuid;iid uuid;kind_name text;v_title text;v_body text;v_options jsonb;choice_no int;can_manage boolean;off int:=greatest(0,least(coalesce((p_data->>'offset')::int,0),10000));q text:=left(coalesce(p_data->>'q',''),100);reply_row recalro_private.circle_replies%rowtype;
begin
if u is null or not exists(select 1 from auth.users where id=u) then raise exception 'Sign in required' using errcode='42501';end if;
if p_action='discover' then return coalesce((select jsonb_agg(to_jsonb(x)) from (select c.id,c.name,c.focus,c.category,c.institution,c.department,c.course_code,c.level,exists(select 1 from recalro_private.study_circle_members n where n.circle_id=c.id and n.user_id=u) as joined from recalro_private.study_circles c where c.discoverable and not c.archived and c.category<>'private' and concat_ws(' ',c.name,c.focus,c.institution,c.department,c.course_code,c.level) ilike '%'||q||'%' order by c.created_at desc limit 25 offset off)x),'[]'::jsonb);end if;
gid:=(p_data->>'id')::uuid;
select * into g from recalro_private.study_circles where id=gid and not archived for update;
if not found then raise exception 'Circle unavailable' using errcode='42501';end if;
select * into m from recalro_private.study_circle_members where circle_id=gid and user_id=u;
if p_action='join_discovered' then
 if not g.discoverable or g.category='private' then raise exception 'Invitation required' using errcode='42501';end if;
 return recalro_private.circle_ops('join',jsonb_build_object('invite_code',g.invite_code,'alias',p_data->>'alias'));
end if;
if m.user_id is null then raise exception 'Circle membership required' using errcode='42501';end if;
can_manage:=g.owner_id=u or m.moderator;
if p_action='settings' then
 if g.owner_id<>u then raise exception 'Owner only' using errcode='42501';end if;
 kind_name:=p_data->>'category';
 update recalro_private.study_circles set category=kind_name,institution=trim(coalesce(p_data->>'institution','')),department=trim(coalesce(p_data->>'department','')),course_code=upper(trim(coalesce(p_data->>'course_code',''))),level=trim(coalesce(p_data->>'level','')),discoverable=kind_name<>'private' and coalesce((p_data->>'discoverable')::boolean,false) where id=gid;
 return jsonb_build_object('ok',true);
elsif p_action='moderator' then
 if g.owner_id<>u then raise exception 'Owner only' using errcode='42501';end if;
 update recalro_private.study_circle_members set moderator=coalesce((p_data->>'enabled')::boolean,false) where circle_id=gid and user_id=(p_data->>'member_id')::uuid and user_id<>u;
 return jsonb_build_object('ok',true);
elsif p_action='workspace' then return jsonb_build_object('category',g.category,'institution',g.institution,'department',g.department,'course_code',g.course_code,'level',g.level,'discoverable',g.discoverable,'can_manage',can_manage,'moderators',(select coalesce(jsonb_agg(user_id),'[]'::jsonb) from recalro_private.study_circle_members where circle_id=gid and moderator and g.owner_id=u));
elsif p_action='items' then
kind_name:=p_data->>'kind';
return coalesce((select jsonb_agg(to_jsonb(x)) from (select i.id,i.kind,i.title,i.body,i.author_alias,i.author_id=u as mine,i.created_at,i.starts_at,i.options,i.document_id,s.user_id as resource_owner,s.title as resource_title,s.course_code,(select count(*) from recalro_private.circle_replies r where r.item_id=i.id and not r.hidden) reply_count,(select choice from recalro_private.circle_votes v where v.item_id=i.id and v.user_id=u) my_vote,(select coalesce(jsonb_object_agg(choice,n),'{}'::jsonb) from (select choice,count(*) n from recalro_private.circle_votes v where v.item_id=i.id group by choice) c) votes from recalro_private.circle_items i left join public.recalro_library_shares s on s.document_id=i.document_id and s.status='approved' where i.circle_id=gid and not i.hidden and i.kind=kind_name and (i.kind<>'resource' or s.document_id is not null) order by i.created_at desc,i.id limit 25 offset off)x),'[]'::jsonb);
elsif p_action='post' then
kind_name:=p_data->>'kind';v_title:=trim(p_data->>'title');v_body:=trim(coalesce(p_data->>'body',''));
if kind_name='announcement' and not can_manage then raise exception 'Moderator only' using errcode='42501';end if;
if (select count(*) from recalro_private.circle_items where author_id=u and created_at>now()-interval '1 day')>=50 then raise exception 'Daily contribution limit reached';end if;
if kind_name='resource' then
 select s.title into v_title from public.recalro_library_shares s where s.document_id=(p_data->>'document_id')::uuid and s.status='approved';if not found then raise exception 'Choose an approved Library resource';end if;
elsif kind_name='flashcard' and length(v_body)=0 then raise exception 'Enter the answer';
elsif kind_name='session' and ((p_data->>'starts_at')::timestamptz<now() or (p_data->>'starts_at')::timestamptz>now()+interval '1 year') then raise exception 'Choose a future session within one year';
elsif kind_name='poll' then
 v_options:=p_data->'options';
 if jsonb_typeof(v_options) is distinct from 'array' or jsonb_array_length(v_options) not between 2 and 4 then raise exception 'Add two to four choices';end if;
 if exists(select 1 from jsonb_array_elements(v_options) x where jsonb_typeof(x)<>'string' or length(trim(x#>>'{}')) not between 1 and 120) then raise exception 'Invalid poll choices';end if;
end if;
insert into recalro_private.circle_items(circle_id,author_id,author_alias,kind,title,body,document_id,starts_at,options) values(gid,u,m.alias,kind_name,v_title,v_body,case when kind_name='resource' then (p_data->>'document_id')::uuid end,case when kind_name='session' then (p_data->>'starts_at')::timestamptz end,v_options) returning id into iid;
return jsonb_build_object('id',iid);
end if;
iid:=(p_data->>'item_id')::uuid;
select * into it from recalro_private.circle_items where id=iid and circle_id=gid and not hidden;
if not found then raise exception 'Contribution unavailable' using errcode='42501';end if;
case p_action
when 'replies' then return coalesce((select jsonb_agg(to_jsonb(x)) from (select r.id,r.author_alias,r.body,r.created_at,r.author_id=u mine from recalro_private.circle_replies r where r.item_id=iid and not r.hidden order by r.created_at desc limit 50 offset off)x),'[]'::jsonb);
when 'reply' then
 if it.kind not in ('discussion','announcement') then raise exception 'This contribution does not accept replies';end if;
 if (select count(*) from recalro_private.circle_replies where author_id=u and created_at>now()-interval '1 day')>=100 then raise exception 'Daily reply limit reached';end if;
 insert into recalro_private.circle_replies(item_id,author_id,author_alias,body) values(iid,u,m.alias,trim(p_data->>'body'));
when 'vote' then
 choice_no:=(p_data->>'choice')::int;if it.kind<>'poll' or choice_no<0 or choice_no>=jsonb_array_length(it.options) then raise exception 'Invalid choice';end if;
 insert into recalro_private.circle_votes(item_id,user_id,choice) values(iid,u,choice_no) on conflict(item_id,user_id) do update set choice=excluded.choice;
when 'hide' then
 if not can_manage and it.author_id<>u then raise exception 'Moderator only' using errcode='42501';end if;update recalro_private.circle_items set hidden=true where id=iid;
when 'hide_reply','report' then
 rid:=nullif(p_data->>'reply_id','')::uuid;
 if rid is not null then select * into reply_row from recalro_private.circle_replies where id=rid and item_id=iid and not hidden;if not found then raise exception 'Reply unavailable';end if;end if;
 if p_action='hide_reply' then if rid is null or (not can_manage and reply_row.author_id<>u) then raise exception 'Moderator only' using errcode='42501';end if;update recalro_private.circle_replies set hidden=true where id=rid;
 else
 if (select count(*) from recalro_private.circle_reports where reporter_id=u and created_at>now()-interval '1 day')>=10 then raise exception 'Daily report limit reached';end if;
 insert into recalro_private.circle_reports(item_id,reply_id,reporter_id,reason) values(iid,rid,u,trim(p_data->>'reason')) on conflict do nothing;
 end if;
else raise exception 'Unknown collaboration action';end case;
return jsonb_build_object('ok',true);
end$$;
create function public.recalro_circle_collab(p_action text,p_data jsonb default '{}'::jsonb) returns jsonb language sql security invoker set search_path='' as $$select recalro_private.circle_collab(p_action,p_data)$$;
revoke all on function recalro_private.circle_collab(text,jsonb),public.recalro_circle_collab(text,jsonb) from public,anon,authenticated;
grant execute on function recalro_private.circle_collab(text,jsonb),public.recalro_circle_collab(text,jsonb) to authenticated;
create function recalro_private.circle_admin(p_action text,p_data jsonb default '{}'::jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare r recalro_private.circle_reports%rowtype;off int:=greatest(0,least(coalesce((p_data->>'offset')::int,0),10000));begin
perform recalro_private.require_admin();
if p_action='reports' then return coalesce((select jsonb_agg(to_jsonb(x)) from (select r.id,r.reason,r.status,r.created_at,c.name circle_name,i.title,case when r.reply_id is null then i.body else p.body end reported_text,i.kind from recalro_private.circle_reports r join recalro_private.circle_items i on i.id=r.item_id join recalro_private.study_circles c on c.id=i.circle_id left join recalro_private.circle_replies p on p.id=r.reply_id order by (r.status='open') desc,r.created_at desc limit 25 offset off)x),'[]'::jsonb);
elsif p_action in ('dismiss','remove') then
select * into r from recalro_private.circle_reports where id=(p_data->>'report_id')::uuid and status='open' for update;if not found then raise exception 'Report already reviewed';end if;
if p_action='remove' then if r.reply_id is null then update recalro_private.circle_items set hidden=true where id=r.item_id;else update recalro_private.circle_replies set hidden=true where id=r.reply_id;end if;end if;
update recalro_private.circle_reports set status=case when p_action='remove' then 'resolved' else 'dismissed' end where id=r.id;
perform recalro_private.audit_event('circle_report_'||p_action,r.id::text);return jsonb_build_object('ok',true);
else raise exception 'Unknown operation';end if;end$$;
create function public.recalro_circle_admin(p_action text,p_data jsonb default '{}'::jsonb) returns jsonb language sql security invoker set search_path='' as $$select recalro_private.circle_admin(p_action,p_data)$$;
revoke all on function recalro_private.circle_admin(text,jsonb),public.recalro_circle_admin(text,jsonb) from public,anon,authenticated;
grant execute on function recalro_private.circle_admin(text,jsonb),public.recalro_circle_admin(text,jsonb) to authenticated;