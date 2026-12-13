create table recalro_private.ai_admission(request_id uuid primary key,user_id uuid not null unique references auth.users on delete cascade,created_at timestamptz not null default clock_timestamp(),expires_at timestamptz not null,state text not null check(state in ('waiting','active')));
alter table recalro_private.ai_admission enable row level security;
revoke all on recalro_private.ai_admission from public,anon,authenticated;
create index on recalro_private.ai_admission(expires_at);
create function recalro_private.ai_admit(p_request_id uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); r recalro_private.ai_admission%rowtype; n integer; ahead integer; stamp timestamptz:=clock_timestamp();
begin
 if u is null or not exists(select 1 from auth.users where id=u) then raise exception 'Sign in required' using errcode='42501';end if;
 perform pg_catalog.pg_advisory_xact_lock(832504721);
 delete from recalro_private.ai_admission where expires_at<=stamp;
 select * into r from recalro_private.ai_admission where user_id=u;
 if found and r.request_id<>p_request_id then return jsonb_build_object('state','duplicate');end if;
 if not found then
  if (select count(*) from recalro_private.ai_admission)>=100 then return jsonb_build_object('state','busy');end if;
  insert into recalro_private.ai_admission(request_id,user_id,expires_at,state) values(p_request_id,u,stamp+interval '20 seconds','waiting') returning * into r;
 end if;
 if r.state='active' then return jsonb_build_object('state','active');end if;
 select count(*) into n from recalro_private.ai_admission where state='active';
 select count(*) into ahead from recalro_private.ai_admission where state='waiting' and (created_at,request_id)<(r.created_at,r.request_id);
 if n+ahead<6 then
 update recalro_private.ai_admission set state='active',expires_at=stamp+interval '120 seconds' where request_id=p_request_id and user_id=u;
 return jsonb_build_object('state','active');
 end if;
 return jsonb_build_object('state','waiting','position',ahead+1);
end$$;
create function recalro_private.ai_release(p_request_id uuid) returns void language sql security definer set search_path='' as $$delete from recalro_private.ai_admission where request_id=p_request_id and user_id=auth.uid()$$;
create function recalro_private.ai_queue_status() returns jsonb language plpgsql security definer set search_path='' as $$begin perform recalro_private.require_admin();return (select jsonb_build_object('active',count(*) filter(where state='active'),'waiting',count(*) filter(where state='waiting'),'capacity',6) from recalro_private.ai_admission where expires_at>clock_timestamp());end$$;
create function public.recalro_ai_admit(p_request_id uuid) returns jsonb language sql security invoker set search_path='' as $$select recalro_private.ai_admit(p_request_id)$$;
create function public.recalro_ai_release(p_request_id uuid) returns void language sql security invoker set search_path='' as $$select recalro_private.ai_release(p_request_id)$$;
create function public.recalro_ai_queue_status() returns jsonb language sql security invoker set search_path='' as $$select recalro_private.ai_queue_status()$$;
revoke all on function recalro_private.ai_admit(uuid),recalro_private.ai_release(uuid),recalro_private.ai_queue_status(),public.recalro_ai_admit(uuid),public.recalro_ai_release(uuid),public.recalro_ai_queue_status() from public,anon,authenticated;
grant execute on function recalro_private.ai_admit(uuid),recalro_private.ai_release(uuid),recalro_private.ai_queue_status(),public.recalro_ai_admit(uuid),public.recalro_ai_release(uuid),public.recalro_ai_queue_status() to authenticated;