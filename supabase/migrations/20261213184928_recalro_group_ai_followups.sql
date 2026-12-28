alter table recalro_private.circle_ai_notes add column parent_id uuid references recalro_private.circle_ai_notes on delete set null;
create index on recalro_private.circle_ai_notes(parent_id);
CREATE OR REPLACE FUNCTION recalro_private.circle_arena(p_action text, p_data jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare u uuid:=auth.uid(); gid uuid:=(p_data->>'id')::uuid;g recalro_private.study_circles%rowtype;m recalro_private.study_circle_members%rowtype;b recalro_private.circle_battles%rowtype;a recalro_private.circle_attempts%rowtype;w date:=date_trunc('week',timezone('utc',now()))::date;v_score int:=0;i int;v_answers jsonb;v_end timestamptz;v_duration int;v_note uuid;v_rows jsonb;v_manage boolean;
begin
if u is null or not exists(select 1 from auth.users where id=u) then raise exception 'Sign in required' using errcode='42501';end if;
select * into g from recalro_private.study_circles where id=gid and not archived for update;
select * into m from recalro_private.study_circle_members where circle_id=gid and user_id=u;
if g.id is null or m.user_id is null then raise exception 'Circle membership required' using errcode='42501';end if;
v_manage:=g.owner_id=u or m.moderator;
if p_action in ('battle','start','submit','launch') then
select * into b from recalro_private.circle_battles where circle_id=gid and week=w;
if p_action='launch' then
 if not v_manage then raise exception 'Moderator only' using errcode='42501';end if;
 if b.id is null then insert into recalro_private.circle_battles(circle_id,week,questions) select gid,w,jsonb_agg(q.question) from (select question from recalro_private.circle_quiz_bank order by random() limit 10) q returning * into b;end if;
end if;
if b.id is null then return jsonb_build_object('available',false,'can_manage',v_manage);end if;
select * into a from recalro_private.circle_attempts where battle_id=b.id and user_id=u;
v_end:=least(coalesce(a.started_at,now())+interval '15 minutes',(w+7)::timestamp at time zone 'UTC');
if p_action='start' and a.user_id is null then insert into recalro_private.circle_attempts(battle_id,user_id) values(b.id,u) returning * into a;v_end:=least(a.started_at+interval '15 minutes',(w+7)::timestamp at time zone 'UTC');end if;
if p_action='submit' then
 if a.user_id is null or a.submitted_at is not null or now()>v_end then raise exception 'Attempt unavailable or expired';end if;
 v_answers:=p_data->'answers';
 if jsonb_typeof(v_answers) is distinct from 'array' or jsonb_array_length(v_answers)<>10 then raise exception 'Submit ten choices';end if;
 for i in 0..9 loop
 if jsonb_typeof(v_answers->i)<>'number' or (v_answers->>i)!~'^[0-3]$' then raise exception 'Invalid answer';end if;
 if (v_answers->>i)::int=(b.questions->i->>'answer')::int then v_score:=v_score+1;end if;
 end loop;
 update recalro_private.circle_attempts set score=v_score,submitted_at=now() where battle_id=b.id and user_id=u returning * into a;
end if;
return jsonb_build_object('available',true,'can_manage',v_manage,'week',w,'started',a.user_id is not null,'submitted',a.submitted_at is not null,'score',a.score,'deadline',v_end,'expired',a.user_id is not null and now()>v_end,'questions',case when a.user_id is not null and a.submitted_at is null and now()<=v_end then (select jsonb_agg(q.value-'answer'-'explanation' order by q.ordinality) from jsonb_array_elements(b.questions) with ordinality q) else '[]'::jsonb end);
elsif p_action='rankings' then
return jsonb_build_object('week',w,'members',(select coalesce(jsonb_agg(to_jsonb(x) order by x.xp desc,x.alias),'[]'::jsonb) from (select member.alias,member.user_id=u as me,coalesce(sum(10+att.score*2),0) xp,count(att.submitted_at) completed,coalesce(sum(att.score),0) correct from recalro_private.study_circle_members member left join recalro_private.circle_battles battle on battle.circle_id=gid and battle.week=w left join recalro_private.circle_attempts att on att.battle_id=battle.id and att.user_id=member.user_id and att.submitted_at is not null where member.circle_id=gid group by member.alias,member.user_id)x),'milestones',(select jsonb_build_object('attempts',count(*),'correct',coalesce(sum(att.score),0),'perfect',count(*) filter(where att.score=10)) from recalro_private.circle_attempts att join recalro_private.circle_battles battle on battle.id=att.battle_id where battle.circle_id=gid and att.submitted_at is not null));
elsif p_action in ('focus','focus_start','focus_leave') then
 if p_action='focus_start' then
 if not v_manage then raise exception 'Moderator only' using errcode='42501';end if;
 v_duration:=(p_data->>'minutes')::int;if v_duration not in (15,25,50) then raise exception 'Choose 15, 25 or 50 minutes';end if;
 insert into recalro_private.circle_focus_rooms(circle_id,ends_at,started_by) values(gid,now()+make_interval(mins=>v_duration),u) on conflict(circle_id) do update set ends_at=excluded.ends_at,started_by=u where recalro_private.circle_focus_rooms.ends_at<=now();
 end if;
 if p_action='focus_leave' then delete from recalro_private.circle_focus_presence where circle_id=gid and user_id=u;else
 select ends_at into v_end from recalro_private.circle_focus_rooms where circle_id=gid;
 if v_end>now() then insert into recalro_private.circle_focus_presence(circle_id,user_id) values(gid,u) on conflict(circle_id,user_id) do update set last_seen=now();end if;end if;
 return jsonb_build_object('ends_at',(select ends_at from recalro_private.circle_focus_rooms where circle_id=gid),'can_manage',v_manage,'present',(select coalesce(jsonb_agg(member.alias),'[]'::jsonb) from recalro_private.circle_focus_presence p join recalro_private.study_circle_members member on member.circle_id=p.circle_id and member.user_id=p.user_id where p.circle_id=gid and p.last_seen>now()-interval '45 seconds'));
elsif p_action='ai_list' then return coalesce((select jsonb_agg(to_jsonb(x) order by x.created_at) from (select id,alias,prompt,answer,parent_id,created_at,author_id=u as mine,v_manage as can_manage from recalro_private.circle_ai_notes where circle_id=gid order by created_at desc limit 20)x),'[]'::jsonb);
elsif p_action='ai_share' then
 if (select count(*) from recalro_private.circle_ai_notes where author_id=u and created_at>now()-interval '1 day')>=15 then raise exception 'Daily shared AI note limit reached';end if;
 v_note:=nullif(p_data->>'parent_id','')::uuid;
 if v_note is not null and not exists(select 1 from recalro_private.circle_ai_notes where id=v_note and circle_id=gid) then raise exception 'Shared note unavailable' using errcode='42501';end if;
 insert into recalro_private.circle_ai_notes(circle_id,author_id,alias,prompt,answer,parent_id) values(gid,u,m.alias,trim(p_data->>'prompt'),trim(p_data->>'answer'),v_note);
elsif p_action='ai_remove' then
 delete from recalro_private.circle_ai_notes where id=(p_data->>'note_id')::uuid and circle_id=gid and (author_id=u or v_manage);
 if not found then raise exception 'Note unavailable' using errcode='42501';end if;
else raise exception 'Unknown arena action';end if;
return jsonb_build_object('ok',true);
end$function$
;