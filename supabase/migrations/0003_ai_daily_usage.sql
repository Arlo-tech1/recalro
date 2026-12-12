-- Atomic per-user daily AI quotas. No client can read or write this table
-- directly; authenticated callers can increment their own counters via RPC.
create table if not exists public.recalro_ai_daily_usage (
  user_id uuid not null references auth.users (id) on delete cascade,
  usage_date date not null,
  feature text not null check (feature in ('tutor', 'voice_session', 'transcribe', 'speech')),
  request_count integer not null default 0 check (request_count >= 0),
  primary key (user_id, usage_date, feature)
);

alter table public.recalro_ai_daily_usage enable row level security;
revoke all on table public.recalro_ai_daily_usage from public, anon, authenticated;

create or replace function public.consume_ai_daily_quota(p_feature text)
returns table (allowed boolean, remaining integer, daily_limit integer)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_daily_limit integer;
  v_usage_date date := timezone('utc', now())::date;
  v_request_count integer;
begin
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;

  v_daily_limit := case p_feature
    when 'tutor' then 50
    when 'voice_session' then 10
    when 'transcribe' then 20
    when 'speech' then 60
    else null
  end;
  if v_daily_limit is null then
    raise exception 'Unsupported AI feature';
  end if;

  insert into public.recalro_ai_daily_usage (user_id, usage_date, feature, request_count)
  values (v_user_id, v_usage_date, p_feature, 1)
  on conflict (user_id, usage_date, feature) do update
    set request_count = least(public.recalro_ai_daily_usage.request_count + 1, v_daily_limit + 1)
  returning request_count into v_request_count;

  return query select
    v_request_count <= v_daily_limit,
    greatest(v_daily_limit - v_request_count, 0),
    v_daily_limit;
end;
$$;

revoke all on function public.consume_ai_daily_quota(text) from public, anon, authenticated;
grant execute on function public.consume_ai_daily_quota(text) to authenticated;
