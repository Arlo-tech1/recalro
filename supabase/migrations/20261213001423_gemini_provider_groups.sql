-- Assign each account once, with an advisory lock to keep concurrent sign-ups balanced.
create table if not exists public.recalro_ai_provider_groups (
  user_id uuid primary key references auth.users (id) on delete cascade,
  provider_slot smallint not null check (provider_slot between 1 and 3)
);
create index if not exists recalro_ai_provider_groups_slot_idx
  on public.recalro_ai_provider_groups (provider_slot);
alter table public.recalro_ai_provider_groups enable row level security;
revoke all on public.recalro_ai_provider_groups from public, anon, authenticated;
grant select on public.recalro_ai_provider_groups to authenticated;
drop policy if exists "Learners can read their own AI group" on public.recalro_ai_provider_groups;
create policy "Learners can read their own AI group" on public.recalro_ai_provider_groups
  for select to authenticated using ((select auth.uid()) = user_id);

create or replace function public.assign_ai_provider_group(p_user_id uuid)
returns smallint language plpgsql security definer set search_path = '' as $$
declare v_slot smallint;
begin
  perform pg_catalog.pg_advisory_xact_lock(728244032, 1);
  select provider_slot into v_slot from public.recalro_ai_provider_groups where user_id = p_user_id;
  if found then return v_slot; end if;
  select slots.slot into v_slot
  from (values (1::smallint), (2::smallint), (3::smallint)) as slots(slot)
  left join public.recalro_ai_provider_groups g on g.provider_slot = slots.slot
  group by slots.slot order by count(g.user_id), slots.slot limit 1;
  insert into public.recalro_ai_provider_groups (user_id, provider_slot) values (p_user_id, v_slot);
  return v_slot;
end;
$$;
revoke all on function public.assign_ai_provider_group(uuid) from public, anon, authenticated;

create or replace function public.assign_ai_provider_group_on_signup()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform public.assign_ai_provider_group(new.id);
  return new;
end;
$$;
revoke all on function public.assign_ai_provider_group_on_signup() from public, anon, authenticated;
drop trigger if exists recalro_assign_ai_provider_group on auth.users;
create trigger recalro_assign_ai_provider_group after insert on auth.users
  for each row execute function public.assign_ai_provider_group_on_signup();

-- Include existing accounts. Signup and backfill use the same lock.
do $$
declare account record;
begin
  for account in select id from auth.users order by created_at, id loop
    perform public.assign_ai_provider_group(account.id);
  end loop;
end;
$$;

create or replace function public.get_ai_provider_group()
returns smallint language sql stable security invoker set search_path = '' as $$
  select provider_slot from public.recalro_ai_provider_groups where user_id = (select auth.uid());
$$;
revoke all on function public.get_ai_provider_group() from public, anon, authenticated;
grant execute on function public.get_ai_provider_group() to authenticated;
