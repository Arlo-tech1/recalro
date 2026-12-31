-- LEADERBOARD. Applied to Recalro on 2026-12-31 as migration 20261231083354.
-- The live migration also included a private question seed; only the schema is tracked here.
-- Answers are generated outside this public repository.
-- Try this schema locally: node tools/dev/staging/start.mjs
-- It only adds things: three private tables and three functions. No existing table is changed.
-- Every point is marked by the database. Nothing is read from user_app_state, which a student's browser writes.

-- Questions, made from released formulas. "beta" means checked by AI and automated tests, not by an academic.
create table recalro_private.ranked_bank(
  question_id text primary key,
  subject text not null check(subject ~ '^[a-z-]{2,40}$'),
  formula_id text not null,
  content_version text not null,
  prompt text not null,
  show text,
  options jsonb not null check(jsonb_typeof(options)='array' and jsonb_array_length(options)=4),
  answer int not null check(answer between 0 and 3),
  explanation text not null,
  status text not null default 'beta' check(status in ('beta','academic')),
  reviewed_by text,
  active boolean not null default true,
  -- A question can't claim academic review without naming the reviewer, and a beta one can't name any.
  check((status='academic')=(length(trim(coalesce(reviewed_by,'')))>1))
);
create index on recalro_private.ranked_bank(subject) where active;
-- Taking part is a choice. No row means the student is never listed. Names are made by the database, so nobody can type one.
create table recalro_private.ranked_players(
  user_id uuid primary key references auth.users on delete cascade,
  nickname text not null unique,
  joined_at timestamptz not null default now()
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
create index on recalro_private.ranked_attempts(day,user_id);
alter table recalro_private.ranked_bank enable row level security;
alter table recalro_private.ranked_players enable row level security;
alter table recalro_private.ranked_attempts enable row level security;
revoke all on recalro_private.ranked_bank,recalro_private.ranked_players,recalro_private.ranked_attempts from public,anon,authenticated;

-- What students see of a week: each player's points. An abandoned challenge scores nothing, and work from before joining is left out.
create function recalro_private.ranked_table(p_from date,p_subject text) returns table(user_id uuid,nickname text,points int,taken int,place bigint) language sql stable security definer set search_path='' as $$
  with t as (
    select p.user_id,p.nickname,coalesce(sum(10+5*a.score) filter(where a.score>=4),0)::int points,count(a.id)::int taken
    from recalro_private.ranked_players p
    left join recalro_private.ranked_attempts a on a.user_id=p.user_id and a.day>=p_from and a.day<p_from+7 and a.started_at>=p.joined_at and a.submitted_at is not null and (p_subject is null or a.subject=p_subject)
    group by p.user_id,p.nickname)
  select t.user_id,t.nickname,t.points,t.taken,rank() over(order by t.points desc) from t where t.points>0
$$;

create function recalro_private.ranked(p_action text,p_data jsonb default '{}'::jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare
  u uuid:=auth.uid();a recalro_private.ranked_attempts%rowtype;p recalro_private.ranked_players%rowtype;
  -- Days and weeks follow Nigerian time. A week starts on Monday.
  today date:=timezone('Africa/Lagos',now())::date;w date:=date_trunc('week',timezone('Africa/Lagos',now()))::date;
  v_subject text:=p_data->>'subject';v_questions jsonb;v_answers jsonb;v_score int:=0;v_people int;v_rows jsonb;v_over boolean;v_name text;
  v_adj text[]:=array['Bright','Swift','Calm','Bold','Clever','Steady','Sunny','Keen','Lucky','Quiet','Brave','Quick','Golden','Silver','Happy','Gentle','Mighty','Curious','Daring','Patient'];
  v_noun text[]:=array['Heron','Falcon','Tiger','Dolphin','Cedar','Comet','River','Otter','Panda','Eagle','Lion','Gazelle','Baobab','Rocket','Kite','Turtle','Parrot','Mango','Planet','Lantern'];
begin
if u is null or not exists(select 1 from auth.users where id=u) then raise exception 'Sign in required' using errcode='42501';end if;
select * into p from recalro_private.ranked_players where user_id=u;

if p_action='status' then
  return jsonb_build_object('joined',p.user_id is not null,'nickname',p.nickname,'week',w,
    'left',greatest(0,3-(select count(*) from recalro_private.ranked_attempts where user_id=u and day=today)),
    'subjects',(select coalesce(jsonb_agg(jsonb_build_object('id',s.subject,'state',case when x.id is null then 'open' when x.submitted_at is not null then 'done' when now()>x.started_at+interval '10 minutes 15 seconds' then 'expired' else 'running' end,'score',x.score) order by s.subject),'[]'::jsonb)
      from (select b.subject from recalro_private.ranked_bank b where b.active group by b.subject having count(distinct b.formula_id)>=8) s
      left join recalro_private.ranked_attempts x on x.user_id=u and x.subject=s.subject and x.day=today));

elsif p_action='join' then
  if p.user_id is not null then return jsonb_build_object('nickname',p.nickname);end if;
  for i in 1..40 loop
    v_name:=v_adj[1+floor(random()*20)::int]||' '||v_noun[1+floor(random()*20)::int]||' '||(10+floor(random()*case when i<20 then 90 else 9990 end))::int;
    insert into recalro_private.ranked_players(user_id,nickname) values(u,v_name) on conflict do nothing;
    select * into p from recalro_private.ranked_players where user_id=u;
    if p.user_id is not null then return jsonb_build_object('nickname',p.nickname);end if;
  end loop;
  raise exception 'Try again in a moment';

elsif p_action='leave' then
  delete from recalro_private.ranked_players where user_id=u;return jsonb_build_object('ok',true);

elsif p_action='start' then
  if p.user_id is null then raise exception 'Join the leaderboard first';end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(u::text,847));
  select * into a from recalro_private.ranked_attempts where user_id=u and subject=v_subject and day=today;
  if a.id is null then
    if (select count(*) from recalro_private.ranked_attempts where user_id=u and day=today)>=3 then raise exception 'You can take three ranked challenges a day';end if;
    -- Eight different formulas. Questions this student has met least often come first, then random order.
    select jsonb_agg(jsonb_build_object('id',q.question_id,'formula',q.formula_id,'prompt',q.prompt,'show',q.show,'options',q.options,'status',q.status,'answer',q.answer,'explanation',q.explanation)) into v_questions from (
      select * from (select s.*,row_number() over(partition by s.formula_id order by s.seen,s.r) k from (
        select b.*,random() r,(select count(*) from recalro_private.ranked_attempts t where t.user_id=u and t.questions @> jsonb_build_array(jsonb_build_object('id',b.question_id))) seen
        from recalro_private.ranked_bank b where b.subject=v_subject and b.active) s) f
      where f.k=1 order by f.seen,f.r limit 8) q;
    if coalesce(jsonb_array_length(v_questions),0)<8 then raise exception 'No ranked challenge for this subject yet';end if;
    insert into recalro_private.ranked_attempts(user_id,subject,day,questions) values(u,v_subject,today,v_questions) returning * into a;
  end if;
  v_over:=a.submitted_at is not null or now()>a.started_at+interval '10 minutes 15 seconds';
  return jsonb_build_object('id',a.id,'subject',a.subject,'over',v_over,'submitted',a.submitted_at is not null,'score',a.score,'seconds',greatest(0,floor(extract(epoch from a.started_at+interval '10 minutes'-now())))::int,
    'questions',(select jsonb_agg(case when v_over then x else x-'answer'-'explanation' end order by n) from jsonb_array_elements(a.questions) with ordinality z(x,n)));

elsif p_action='submit' then
  select * into a from recalro_private.ranked_attempts where id=(p_data->>'id')::uuid and user_id=u for update;
  if a.id is null then raise exception 'Attempt not found';end if;
  -- Sent twice after a dropped connection: the first result stands.
  if a.submitted_at is not null then return jsonb_build_object('score',a.score,'points',case when a.score>=4 then 10+5*a.score else 0 end,'questions',a.questions);end if;
  if now()>a.started_at+interval '10 minutes 15 seconds' then raise exception 'Time ran out before your answers arrived';end if;
  v_answers:=p_data->'answers';
  if jsonb_typeof(v_answers) is distinct from 'array' or jsonb_array_length(v_answers)<>8 then raise exception 'Submit eight choices';end if;
  for i in 0..7 loop
    -- null is an unanswered question.
    if jsonb_typeof(v_answers->i)<>'null' and (v_answers->>i)!~'^[0-3]$' then raise exception 'Invalid answer';end if;
    if (v_answers->>i)=(a.questions->i->>'answer') then v_score:=v_score+1;end if;
  end loop;
  update recalro_private.ranked_attempts set score=v_score,submitted_at=now() where id=a.id;
  return jsonb_build_object('score',v_score,'points',case when v_score>=4 then 10+5*v_score else 0 end,'questions',a.questions);

elsif p_action='board' then
  if p_data->>'week'='last' then w:=w-7;end if;
  -- You see others only if they can see you, and never a board of one or two people.
  select count(*) into v_people from recalro_private.ranked_players;
  if p.user_id is null or v_people<3 then return jsonb_build_object('available',false,'joined',p.user_id is not null,'needed',greatest(3-v_people,0));end if;
  select coalesce(jsonb_agg(jsonb_build_object('place',t.place,'name',t.nickname,'me',t.user_id=u,'points',t.points,'taken',t.taken) order by t.place,t.nickname),'[]'::jsonb) into v_rows
    from (select *,row_number() over(order by z.place,z.nickname) n from recalro_private.ranked_table(w,v_subject) z) t where t.n<=20 or t.user_id=u;
  return jsonb_build_object('available',true,'joined',true,'week',w,'rows',v_rows);
end if;
raise exception 'Unknown ranked action';
end$$;
create function public.recalro_ranked(p_action text,p_data jsonb default '{}'::jsonb) returns jsonb language sql security invoker set search_path='' as $$select recalro_private.ranked(p_action,p_data)$$;
revoke all on function recalro_private.ranked_table(date,text),recalro_private.ranked(text,jsonb),public.recalro_ranked(text,jsonb) from public,anon,authenticated;
grant execute on function recalro_private.ranked(text,jsonb),public.recalro_ranked(text,jsonb) to authenticated;

-- Undo:
-- drop function public.recalro_ranked(text,jsonb);drop function recalro_private.ranked(text,jsonb);drop function recalro_private.ranked_table(date,text);
-- drop table recalro_private.ranked_attempts,recalro_private.ranked_players,recalro_private.ranked_bank;
