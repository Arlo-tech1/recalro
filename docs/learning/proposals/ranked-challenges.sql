-- PROPOSAL, NOT APPLIED. Verified rankings for study circles.
-- Kept outside supabase/migrations on purpose, so no tool can apply it by accident.
-- Try it locally:  node tools/dev/staging/start.mjs docs/learning/proposals/ranked-challenges.sql
-- Every point here is marked by the database. Nothing is read from user_app_state, which a student's browser writes.

-- Questions. Filled by the owner from academically approved, published content only.
create table recalro_private.ranked_bank(
  question_id text primary key,
  subject text not null check(subject ~ '^[a-z-]{2,40}$'),
  content_version text not null,
  prompt text not null,
  options jsonb not null check(jsonb_typeof(options)='array' and jsonb_array_length(options)=4),
  answer int not null check(answer between 0 and 3),
  explanation text not null,
  approved_by text not null check(length(trim(approved_by))>1),
  approved_at date not null
);
-- Taking part is a separate, reversible choice for each circle. No row means the student is never listed.
create table recalro_private.ranked_optins(
  circle_id uuid not null,user_id uuid not null,joined_at timestamptz not null default now(),
  primary key(circle_id,user_id),
  foreign key(circle_id,user_id) references recalro_private.study_circle_members on delete cascade
);
-- One attempt per subject per day. The questions are copied in, so later edits can't change a past result.
create table recalro_private.ranked_attempts(
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade,
  subject text not null,day date not null,questions jsonb not null,
  started_at timestamptz not null default now(),submitted_at timestamptz,
  score int check(score between 0 and 8),
  unique(user_id,subject,day)
);
create index on recalro_private.ranked_attempts(user_id,day);
alter table recalro_private.ranked_bank enable row level security;
alter table recalro_private.ranked_optins enable row level security;
alter table recalro_private.ranked_attempts enable row level security;
revoke all on recalro_private.ranked_bank,recalro_private.ranked_optins,recalro_private.ranked_attempts from public,anon,authenticated;

create function recalro_private.ranked(p_action text,p_data jsonb default '{}'::jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare
  u uuid:=auth.uid();gid uuid;a recalro_private.ranked_attempts%rowtype;
  today date:=timezone('utc',now())::date;w date:=date_trunc('week',timezone('utc',now()))::date;
  v_subject text;v_questions jsonb;v_answers jsonb;v_score int:=0;v_people int;v_in boolean;v_board jsonb;v_sort text;
begin
if u is null or not exists(select 1 from auth.users where id=u) then raise exception 'Sign in required' using errcode='42501';end if;

if p_action='start' then
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(u::text,847));
  v_subject:=p_data->>'subject';
  select * into a from recalro_private.ranked_attempts where user_id=u and subject=v_subject and day=today;
  if a.id is null then
    if (select count(*) from recalro_private.ranked_attempts where user_id=u and day=today)>=3 then raise exception 'You can take three ranked challenges a day';end if;
    -- Questions this student has met least often come first, then random order.
    select jsonb_agg(jsonb_build_object('id',q.question_id,'prompt',q.prompt,'options',q.options,'answer',q.answer,'explanation',q.explanation)) into v_questions from (
      select b.* from recalro_private.ranked_bank b where b.subject=v_subject
      order by (select count(*) from recalro_private.ranked_attempts t where t.user_id=u and t.questions @> jsonb_build_array(jsonb_build_object('id',b.question_id))),random() limit 8) q;
    if coalesce(jsonb_array_length(v_questions),0)<8 then raise exception 'No ranked challenge for this subject yet';end if;
    insert into recalro_private.ranked_attempts(user_id,subject,day,questions) values(u,v_subject,today,v_questions) returning * into a;
  end if;
  return jsonb_build_object('id',a.id,'subject',a.subject,'submitted',a.submitted_at is not null,'score',a.score,'deadline',a.started_at+interval '10 minutes',
    'questions',(select jsonb_agg(case when a.submitted_at is null then x-'answer'-'explanation' else x end) from jsonb_array_elements(a.questions) x));

elsif p_action='submit' then
  select * into a from recalro_private.ranked_attempts where id=(p_data->>'id')::uuid and user_id=u for update;
  if a.id is null or a.submitted_at is not null or now()>a.started_at+interval '10 minutes 15 seconds' then raise exception 'Attempt unavailable or expired';end if;
  v_answers:=p_data->'answers';
  if jsonb_typeof(v_answers) is distinct from 'array' or jsonb_array_length(v_answers)<>8 then raise exception 'Submit eight choices';end if;
  for i in 0..7 loop
    -- null is an unanswered question.
    if jsonb_typeof(v_answers->i)<>'null' and (v_answers->>i)!~'^[0-3]$' then raise exception 'Invalid answer';end if;
    if (v_answers->>i)=(a.questions->i->>'answer') then v_score:=v_score+1;end if;
  end loop;
  update recalro_private.ranked_attempts set score=v_score,submitted_at=now() where id=a.id;
  return jsonb_build_object('score',v_score,'questions',a.questions);

elsif p_action in ('join','leave','board') then
  gid:=(p_data->>'circle')::uuid;
  if not exists(select 1 from recalro_private.study_circle_members m join recalro_private.study_circles c on c.id=m.circle_id where m.circle_id=gid and m.user_id=u and not c.archived) then raise exception 'Circle membership required' using errcode='42501';end if;
  if p_action='join' then insert into recalro_private.ranked_optins(circle_id,user_id) values(gid,u) on conflict do nothing;return jsonb_build_object('ok',true);end if;
  if p_action='leave' then delete from recalro_private.ranked_optins where circle_id=gid and user_id=u;return jsonb_build_object('ok',true);end if;
  select count(*),coalesce(bool_or(user_id=u),false) into v_people,v_in from recalro_private.ranked_optins where circle_id=gid;
  -- You see others only if they can see you, and never a board of one or two people.
  if not v_in or v_people<3 then return jsonb_build_object('available',false,'joined',v_in,'needed',greatest(3-v_people,0));end if;
  v_sort:=coalesce(p_data->>'sort','points');v_subject:=p_data->>'subject';
  if v_sort not in ('points','days','accuracy','mastered') then raise exception 'Unknown ranking';end if;
  with t as (
    select o.user_id,m.alias,o.joined_at,
      coalesce(sum(10+5*x.score) filter(where x.score>=4),0)::int points,
      count(distinct x.day)::int days,
      count(*) filter(where x.score>=7)::int mastered,
      case when count(x.id)>=2 then round(100.0*sum(x.score)/(8*count(x.id)))::int end accuracy
    from recalro_private.ranked_optins o
    join recalro_private.study_circle_members m using(circle_id,user_id)
    -- Only finished work from this week counts, and nothing from before the student chose to take part.
    left join recalro_private.ranked_attempts x on x.user_id=o.user_id and x.submitted_at is not null and x.day>=w and x.submitted_at>=o.joined_at and (v_subject is null or x.subject=v_subject)
    where o.circle_id=gid group by o.user_id,m.alias,o.joined_at
  ), v as (select t.*,case v_sort when 'points' then points when 'days' then days when 'mastered' then mastered else accuracy end val from t),
  r as (select v.*,rank() over(order by val desc) place from v where val>0)
  select coalesce(jsonb_agg(jsonb_build_object('place',place,'alias',alias,'me',user_id=u,'value',val) order by place,alias),'[]'::jsonb) into v_board from r where place<=10 or user_id=u;
  return jsonb_build_object('available',true,'joined',true,'week',w,'sort',v_sort,'subject',v_subject,'rows',v_board);
end if;
raise exception 'Unknown ranked action';
end$$;
create function public.recalro_ranked(p_action text,p_data jsonb default '{}'::jsonb) returns jsonb language sql security invoker set search_path='' as $$select recalro_private.ranked(p_action,p_data)$$;
revoke all on function recalro_private.ranked(text,jsonb),public.recalro_ranked(text,jsonb) from public,anon,authenticated;
grant execute on function recalro_private.ranked(text,jsonb),public.recalro_ranked(text,jsonb) to authenticated;

-- Undo:
-- drop function public.recalro_ranked(text,jsonb);drop function recalro_private.ranked(text,jsonb);
-- drop table recalro_private.ranked_attempts,recalro_private.ranked_optins,recalro_private.ranked_bank;
