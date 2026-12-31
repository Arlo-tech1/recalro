/* The leaderboard database, against local staging only:
   node tools/dev/staging/start.mjs docs/learning/proposals/leaderboard.sql   then   node tests/e2e/leaderboard-db.mjs [gateway port] */
import { execFileSync } from "node:child_process";
const G = +(process.argv[2] || 5191), PG = G + 2, run = Date.now(); let bad = 0;
const ok = (n, c, x = "") => { if (!c) bad++; console.log(c ? "PASS" : "FAIL", n, c ? "" : JSON.stringify(x)); };
const sql = (q) => execFileSync("/opt/homebrew/bin/psql", ["-h", "127.0.0.1", "-p", PG, "-U", "postgres", "-qAt", "-v", "ON_ERROR_STOP=1", "-c", q], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
const refused = (q) => { try { sql(q); return false; } catch { return true; } };
const post = async (p, body, tok) => { const r = await fetch(`http://127.0.0.1:${G}${p}`, { method: "POST", headers: { "content-type": "application/json", ...(tok ? { authorization: `Bearer ${tok}` } : {}) }, body: JSON.stringify(body) }); return { s: r.status, b: await r.json().catch(() => null) }; };
const user = async (n) => { const e = `rank-${n}-${run}@example.test`, password = "Test-pass-9182!"; await post("/auth/v1/signup", { email: e, password }); const r = (await post("/auth/v1/token?grant_type=password", { email: e, password })).b; return { id: r.user.id, email: e, tok: r.access_token, rank: (a, d = {}) => post("/rest/v1/rpc/recalro_ranked", { p_action: a, p_data: d }, r.access_token) }; };
// Four made-up subjects, 12 formulas each, so the real questions aren't touched.
sql(`insert into recalro_private.ranked_bank(question_id,subject,formula_id,content_version,prompt,options,answer,explanation) select s||'-'||n||'-'||v,s,s||n,'1','Test '||n,'["a","b","c","d"]',n%4,'Test only' from generate_series(1,12) n, generate_series(1,2) v, unnest(array['test-a','test-b','test-c','test-d']) s on conflict do nothing`);
sql("delete from recalro_private.ranked_players");
const [A, B, C, D] = await Promise.all(["a", "b", "c", "d"].map(user));
const key = (id) => JSON.parse(sql(`select jsonb_agg((x->>'answer')::int order by n) from recalro_private.ranked_attempts, jsonb_array_elements(questions) with ordinality z(x,n) where id='${id}'`));
const play = async (U, subject, right) => { const s = (await U.rank("start", { subject })).b, k = key(s.id); return (await U.rank("submit", { id: s.id, answers: k.map((x, i) => (i < right ? x : (x + 1) % 4)) })).b; };

ok("signed-out visitors are refused", (await post("/rest/v1/rpc/recalro_ranked", { p_action: "status", p_data: {} })).s >= 400);
ok("tables can't be read directly", (await fetch(`http://127.0.0.1:${G}/rest/v1/ranked_bank`, { headers: { authorization: `Bearer ${A.tok}` } })).status === 404);
ok("the points table can't be called directly", (await post("/rest/v1/rpc/ranked_table", { p_from: "2026-01-01", p_subject: null }, A.tok)).s >= 400);
ok("a question can't pretend to be academically reviewed", refused("update recalro_private.ranked_bank set status='academic' where question_id='test-a-1-1'") && refused("update recalro_private.ranked_bank set reviewed_by='Dr Someone' where question_id='test-a-1-1'"));
let r = await A.rank("status"); ok("nobody takes part by default", r.b.joined === false && r.b.nickname === null && r.b.left === 3 && r.b.subjects.some((x) => x.id === "test-a" && x.state === "open"), r);
ok("playing needs joining first", (await A.rank("start", { subject: "test-a" })).s >= 400);
r = await A.rank("board"); ok("no board before joining", r.b.available === false && r.b.joined === false && !("rows" in r.b), r);
r = await A.rank("join", { nickname: "Rude Name" }); const nameA = r.b.nickname; ok("the database makes the name, not the student", /^[A-Z][a-z]+ [A-Z][a-z]+ \d+$/.test(nameA) && nameA !== "Rude Name", r);
ok("joining twice changes nothing", (await A.rank("join")).b.nickname === nameA);
await B.rank("join"); r = await A.rank("board"); ok("no board until three people join", r.b.available === false && r.b.needed === 1, r); await C.rank("join");

const s = (await A.rank("start", { subject: "test-a" })).b;
ok("answers are not sent with the questions", s.questions.length === 8 && s.questions.every((q) => !("answer" in q) && !("explanation" in q) && q.status === "beta"), s);
ok("eight different formulas", new Set(s.questions.map((q) => q.formula)).size === 8);
ok("ten minutes, counted by the server", s.seconds > 580 && s.seconds <= 600, s.seconds);
const again = (await A.rank("start", { subject: "test-a" })).b; ok("reopening gives the same questions in the same order", again.id === s.id && JSON.stringify(again.questions) === JSON.stringify(s.questions));
ok("another student can't submit it", (await B.rank("submit", { id: s.id, answers: key(s.id) })).s >= 400);
ok("a made-up score is ignored and bad answers refused", (await A.rank("submit", { id: s.id, score: 8 })).s >= 400 && (await A.rank("submit", { id: s.id, answers: Array(8).fill(9) })).s >= 400);
r = await A.rank("submit", { id: s.id, answers: key(s.id) }); ok("the database marks it", r.b.score === 8 && r.b.points === 50 && r.b.questions.every((q) => "answer" in q), r);
r = await A.rank("submit", { id: s.id, answers: Array(8).fill(null) }); ok("sending it twice keeps the first result", r.b.score === 8, r);
ok("one attempt per subject per day", (await A.rank("start", { subject: "test-a" })).b.submitted === true);
await A.rank("start", { subject: "test-b" }); await A.rank("start", { subject: "test-c" });
ok("three challenges a day at most", (await A.rank("start", { subject: "test-d" })).s >= 400 && (await A.rank("status")).b.left === 0);
const both = await Promise.all([1, 2, 3, 4].map(() => B.rank("start", { subject: "test-a" }))); ok("simultaneous starts give one attempt", new Set(both.map((x) => x.b.id)).size === 1, both);
r = await play(B, "test-a", 5); ok("part marks", r.score === 5 && r.points === 35, r);
const late = (await B.rank("start", { subject: "test-b" })).b.id; sql(`update recalro_private.ranked_attempts set started_at=now()-interval '11 minutes' where id='${late}'`);
ok("late answers are refused", (await B.rank("submit", { id: late, answers: key(late) })).s >= 400);
r = (await B.rank("start", { subject: "test-b" })).b; ok("after time runs out the answers can be studied", r.over === true && r.submitted === false && "answer" in r.questions[0], r);
const cid = (await C.rank("start", { subject: "test-a" })).b.id; r = await C.rank("submit", { id: cid, answers: [...key(cid).slice(0, 3), null, null, null, null, null] }); ok("unanswered questions are wrong, not an error, and under 4 scores no points", r.b.score === 3 && r.b.points === 0, r);

r = (await A.rank("board")).b; ok("points are right, in order, and zero isn't listed", JSON.stringify(r.rows.map((x) => [x.place, x.points, x.taken, x.me])) === JSON.stringify([[1, 50, 1, true], [2, 35, 1, false]]), r);
ok("no ids or emails in the board", !JSON.stringify(r).includes("@") && ![A, B, C].some((x) => JSON.stringify(r).includes(x.id)));
r = (await A.rank("board", { subject: "test-b" })).b; ok("a subject filter only counts that subject", r.rows.length === 0, r);
sql(`update recalro_private.ranked_attempts set day=day-7,started_at=started_at-interval '7 days' where user_id='${B.id}'; update recalro_private.ranked_players set joined_at=joined_at-interval '20 days' where user_id='${B.id}'`);
ok("a new week starts from zero", (await A.rank("board")).b.rows.length === 1); r = (await A.rank("board", { week: "last" })).b; ok("last week's result can be seen", r.rows.length === 1 && r.rows[0].points === 35, r);
sql(`update recalro_private.ranked_bank set active=false where formula_id in (select 'test-d'||n from generate_series(1,5) n)`);
ok("a subject closes when too few formulas are left", !(await B.rank("status")).b.subjects.some((x) => x.id === "test-d") && (await B.rank("start", { subject: "test-d" })).s >= 400);
await C.rank("leave"); r = (await A.rank("board")).b; ok("leaving removes a student at once", r.available === false && (await C.rank("status")).b.joined === false, r);
await C.rank("join"); ok("leaving and joining again doesn't give another try", (await C.rank("start", { subject: "test-a" })).b.submitted === true);
await A.rank("leave"); await A.rank("join"); r = (await A.rank("board")).b; ok("work from before joining isn't counted", !r.rows.some((x) => x.me), r);
await Promise.all([D.rank("join"), D.rank("join"), D.rank("join")]); ok("joining several times at once gives one name", sql(`select count(*) from recalro_private.ranked_players where user_id='${D.id}'`) === "1");
sql(`delete from auth.users where id='${A.id}'`); ok("deleting an account deletes its place and results", sql(`select (select count(*) from recalro_private.ranked_attempts where user_id='${A.id}')+(select count(*) from recalro_private.ranked_players where user_id='${A.id}')`) === "0");
sql("delete from recalro_private.ranked_bank where subject like 'test-%'; delete from recalro_private.ranked_players");
console.log(bad ? `${bad} FAILED` : "ALL PASS"); process.exit(bad ? 1 : 0);
