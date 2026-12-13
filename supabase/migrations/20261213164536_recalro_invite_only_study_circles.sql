create table recalro_private.study_circles(id uuid primary key default gen_random_uuid(),owner_id uuid not null references auth.users on delete cascade,name text not null check(char_length(name) between 1 and 60),focus text not null check(char_length(focus) between 1 and 120),weekly_goal int not null check(weekly_goal between 10 and 10000),invite_code uuid not null unique default gen_random_uuid(),archived boolean not null default false,created_at timestamptz not null default now());
create table recalro_private.study_circle_members(circle_id uuid not null references recalro_private.study_circles on delete cascade,user_id uuid not null references auth.users on delete cascade,alias text not null check(char_length(alias) between 1 and 40),joined_at timestamptz not null default now(),primary key(circle_id,user_id));
create index on recalro_private.study_circle_members(user_id);
create table recalro_private.study_circle_progress(circle_id uuid not null,user_id uuid not null,week date not null,reviews int not null check(reviews between 0 and 1000),primary key(circle_id,user_id,week),foreign key(circle_id,user_id) references recalro_private.study_circle_members on delete cascade);
alter table recalro_private.study_circles enable row level security;
alter table recalro_private.study_circle_members enable row level security;
alter table recalro_private.study_circle_progress enable row level security;
revoke all on recalro_private.study_circles,recalro_private.study_circle_members,recalro_private.study_circle_progress from public,anon,authenticated;
create function recalro_private.circle_ops(p_action text,p_data jsonb default '{}'::jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid();g recalro_private.study_circles%rowtype;gid uuid;alias_name text;w date:=date_trunc('week',timezone('utc',now()))::date;target uuid;cnt int;
begin
if u is null or not exists(select 1 from auth.users where id=u) then raise exception 'Sign in required' using errcode='42501';end if;
if p_action='list' then
return coalesce((select jsonb_agg(to_jsonb(q) order by q.created_at desc) from (select c.id,c.name,c.focus,c.weekly_goal,c.created_at,c.owner_id=u as is_owner,(select count(*) from recalro_private.study_circle_members m where m.circle_id=c.id) member_count,(select coalesce(sum(p.reviews),0) from recalro_private.study_circle_progress p where p.circle_id=c.id and p.week=w) reviews from recalro_private.study_circles c join recalro_private.study_circle_members m on m.circle_id=c.id where m.user_id=u and not c.archived) q),'[]'::jsonb);
elsif p_action in ('create','join') then
perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(u::text,846));
alias_name:=trim(p_data->>'alias');
if alias_name is null or length(alias_name) not between 1 and 40 then raise exception 'Choose a display alias (1–40 characters)';end if;
if (select count(*) from recalro_private.study_circle_members m join recalro_private.study_circles c on c.id=m.circle_id where m.user_id=u and not c.archived)>=10 then raise exception 'You can participate in up to ten active circles';end if;
if p_action='create' then
if (select count(*) from recalro_private.study_circles where owner_id=u and not archived)>=5 then raise exception 'You can own up to five active circles';end if;
insert into recalro_private.study_circles(owner_id,name,focus,weekly_goal) values(u,trim(p_data->>'name'),trim(p_data->>'focus'),(p_data->>'goal')::int) returning * into g;
else
select * into g from recalro_private.study_circles where invite_code=(p_data->>'invite_code')::uuid and not archived for update;
if not found then raise exception 'Invitation is invalid or expired';end if;
if exists(select 1 from recalro_private.study_circle_members where circle_id=g.id and user_id=u) then return jsonb_build_object('id',g.id);end if;
if (select count(*) from recalro_private.study_circle_members where circle_id=g.id)>=30 then raise exception 'This circle is full';end if;
end if;
insert into recalro_private.study_circle_members(circle_id,user_id,alias) values(g.id,u,alias_name);
return jsonb_build_object('id',g.id);
end if;
gid:=(p_data->>'id')::uuid;
select * into g from recalro_private.study_circles where id=gid and not archived for update;
if not found or not exists(select 1 from recalro_private.study_circle_members where circle_id=gid and user_id=u) then raise exception 'Circle unavailable' using errcode='42501';end if;
case p_action
when 'detail' then return jsonb_build_object('id',g.id,'name',g.name,'focus',g.focus,'goal',g.weekly_goal,'is_owner',g.owner_id=u,'invite_code',case when g.owner_id=u then g.invite_code else null end,'week',w,'members',(select coalesce(jsonb_agg(jsonb_build_object('id',case when g.owner_id=u then m.user_id else null end,'alias',m.alias,'me',m.user_id=u,'owner',m.user_id=g.owner_id,'reviews',coalesce(p.reviews,0)) order by m.joined_at),'[]'::jsonb) from recalro_private.study_circle_members m left join recalro_private.study_circle_progress p on p.circle_id=m.circle_id and p.user_id=m.user_id and p.week=w where m.circle_id=gid));
when 'progress' then insert into recalro_private.study_circle_progress(circle_id,user_id,week,reviews) values(gid,u,w,(p_data->>'reviews')::int) on conflict(circle_id,user_id,week) do update set reviews=excluded.reviews;
when 'leave' then if g.owner_id=u then raise exception 'Owners must archive their circle';end if;delete from recalro_private.study_circle_members where circle_id=gid and user_id=u;
when 'rotate','archive','remove' then
if g.owner_id<>u then raise exception 'Only the owner can manage this circle' using errcode='42501';end if;
if p_action='rotate' then update recalro_private.study_circles set invite_code=gen_random_uuid() where id=gid;
elsif p_action='archive' then update recalro_private.study_circles set archived=true,invite_code=gen_random_uuid() where id=gid;
else target:=(p_data->>'member_id')::uuid;if target=u then raise exception 'Cannot remove the owner';end if;delete from recalro_private.study_circle_members where circle_id=gid and user_id=target;end if;
else raise exception 'Unknown circle operation';
end case;
return jsonb_build_object('ok',true);
end$$;
create function public.recalro_circle_ops(p_action text,p_data jsonb default '{}'::jsonb) returns jsonb language sql security invoker set search_path='' as $$select recalro_private.circle_ops(p_action,p_data)$$;
revoke all on function recalro_private.circle_ops(text,jsonb),public.recalro_circle_ops(text,jsonb) from public,anon,authenticated;
grant execute on function recalro_private.circle_ops(text,jsonb),public.recalro_circle_ops(text,jsonb) to authenticated;