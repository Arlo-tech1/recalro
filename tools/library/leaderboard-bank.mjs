#!/usr/bin/env node
/* Makes the leaderboard's questions from the formulas that are live now.

   node tools/library/leaderboard-bank.mjs --out ../leaderboards-questions.sql [--with-setup] [--check answers.json]

   The file holds the answers, so it is written outside this repository and run in the
   Supabase SQL Editor. Running a newer file updates the questions and retires any whose
   formula has been changed, switched off or removed. Past results are never touched.
   --with-setup puts the tables and functions (the tracked leaderboard migration) first.
   --check also writes the numbers behind each question for tests/leaderboard-check.py. */
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { brokenTeX } from "./formulas.mjs";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../.."), rq = createRequire(import.meta.url);
const Z = rq("../../app/formula-quiz.js"), M = rq("../../app/formula-math.js");
const arg = (n) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : null; }, out = arg("--out") && path.resolve(arg("--out"));
if (!out) { console.error("Say where to write it: --out ../leaderboards-questions.sql"); process.exit(1); }
if (!path.relative(ROOT, out).startsWith("..")) { console.error("This file holds the answers. Write it outside the repository."); process.exit(1); }
const PER_SUBJECT = 110, json = (p) => JSON.parse(fs.readFileSync(path.join(ROOT, p), "utf8"));
const offDoc = json("data/formulas-off.json"), off = new Set(offDoc.off.map((x) => (typeof x === "string" ? x : x.id)));
const DIR = path.join(ROOT, "data/library/formulas"), formulas = new Map();
for (const f of fs.readdirSync(DIR)) if (!["index.json", "book.json"].includes(f)) for (const x of JSON.parse(fs.readFileSync(path.join(DIR, f), "utf8")).formulas) if (!formulas.has(x.id) && !off.has(x.id)) formulas.set(x.id, x);

const num = (n) => M.show(n, 3).replace(/ × 10\^(-?\d+)/, (_, e) => ` \\times 10^{${e}}`).replace(/(?<![\d.])(\d{2,3})(\d{3})\b/, "$1\\,$2");
const unitTex = (u) => (u === "°" ? "°" : u === "%" ? "\\%" : u ? `\\text{ ${u}}` : "");
const evalAs = (f, src, given) => { const env = {}; for (const v of f.vars) { const k = given[v.s] ?? v.const; if (k != null) env[v.s] = v.deg ? (k * Math.PI) / 180 : k; } return M.evaluate(M.parse(src, [...f.vars.map((v) => v.s), "x"]), env); };
const far = (a, list) => list.every((b) => Math.abs(a - b) > 0.08 * Math.max(Math.abs(a), Math.abs(b)));

/* A calculation with four answers. The wrong ones come from the formula's own common mistakes, then from everyday slips. */
function numeric(f, p, r) {
  const q = Z.build({ type: "problem", f: f.id, seed: 1, n: f.problems.indexOf(p) }, formulas);
  if (q.kind !== "number" || q.find !== p.find || q.prompt !== p.q) return null;
  const v = f.vars.find((x) => x.s === p.find), right = q.answer, pool = [];
  if (p.find === f.target) for (const w of f.wrong) pool.push(evalAs(f, w.e, p.given));
  for (const k of Object.keys(p.given)) if (p.given[k] && !f.vars.find((x) => x.s === k)?.deg) pool.push(evalAs(f, f.solve[p.find], { ...p.given, [k]: 1 / p.given[k] }));
  pool.push(right * 2, right / 2, right * 4, right / 4);
  const share = right > 0 && right <= 1 && /efficien|chance|probab|fraction|share/i.test(v.name); // none of these can pass 1
  const size = (x) => Math.abs(Math.log10(Math.abs(x / right))), picks = [right];
  for (const x of pool.filter((y) => Number.isFinite(y) && y !== 0 && !(share && y > 1) && Math.sign(y) === Math.sign(right) && size(y) < 3)) if (picks.length < 4 && far(x, picks)) picks.push(x);
  if (picks.length < 4) return null;
  const order = picks.map((x) => ({ x, k: r() })).sort((a, b) => a.k - b.k).map((o) => o.x);
  return { prompt: p.q, show: null, options: order.map((x) => `$${num(x)}${unitTex(v.unit)}$`), answer: order.indexOf(right), explanation: q.explain, check: { given: p.given, find: p.find, values: order } };
}
function choice(f, type, seed) {
  const q = Z.build({ type, f: f.id, seed }, formulas);
  if (q.type !== type || q.kind !== "options" || q.options.length !== 4 || q.options.filter((o) => o.ok).length !== 1 || new Set(q.options.map((o) => o.html)).size !== 4) return null;
  return { prompt: q.prompt, show: q.show || null, options: q.options.map((o) => o.html), answer: q.options.findIndex((o) => o.ok), explanation: q.explain, check: {} };
}
const rows = [], counts = {};
for (const subject of [...new Set([...formulas.values()].map((f) => f.subject))].sort()) {
  const list = [...formulas.values()].filter((f) => f.subject === subject), rounds = [[], [], [], [], []];
  for (const f of list) {
    const h = [...f.id].reduce((s, c) => (s * 31 + c.charCodeAt(0)) >>> 0, 7), r = M.rng(h), add = (round, key, q) => { if (q) rounds[round].push({ id: `${f.id}:${key}`, subject, formula: f.id, version: String(f.review.version), type: key.replace(/\d/g, ""), ...q }); };
    if (f.kind === "relation" && f.lhs === f.target) f.problems.slice(0, 2).forEach((p, i) => add(i * 2, `calc${i + 1}`, numeric(f, p, r)));
    add(1, "choose", choice(f, "choose", h)); add(3, "missing", choice(f, "missing", h + 1)); if (subject !== "mathematics") add(4, "unit", choice(f, "unit", h + 2));
  }
  const take = rounds.flat().slice(0, PER_SUBJECT); rows.push(...take); counts[subject] = `${take.length} questions from ${new Set(take.map((x) => x.formula)).size} formulas`;
}
for (const q of rows) { const b = brokenTeX([q.prompt, q.options, q.explanation, q.show ? `$${q.show}$` : ""]); if (b.length) { console.error(`${q.id}: maths "${b[0]}" can't be shown`); process.exit(1); } }
const S = (s) => (s == null ? "null" : `'${String(s).replace(/'/g, "''")}'`);
const seed = `-- Leaderboard questions, made ${new Date().toISOString().slice(0, 10)} from the live formulas. CONTAINS ANSWERS: keep this file private.
-- Safe to run again. It updates questions, retires old ones and never changes a student's results.
update recalro_private.ranked_bank set active=false;
insert into recalro_private.ranked_bank(question_id,subject,formula_id,content_version,prompt,show,options,answer,explanation) values
${rows.map((q) => `(${[S(q.id), S(q.subject), S(q.formula), S(q.version), S(q.prompt), S(q.show), S(JSON.stringify(q.options)), q.answer, S(q.explanation)].join(",")})`).join(",\n")}
on conflict(question_id) do update set subject=excluded.subject,formula_id=excluded.formula_id,content_version=excluded.content_version,prompt=excluded.prompt,show=excluded.show,options=excluded.options,answer=excluded.answer,explanation=excluded.explanation,status='beta',reviewed_by=null,active=true;
`;
const setup = process.argv.includes("--with-setup") ? fs.readFileSync(path.join(ROOT, "supabase/migrations/20261231083354_recalro_ranked_leaderboard_20261231.sql"), "utf8") : "";
fs.writeFileSync(out, setup ? `begin;\n${setup}\n${seed}\ncommit;\nselect subject,count(*) questions from recalro_private.ranked_bank where active group by subject order by subject;\n` : `begin;\n${seed}commit;\n`);
if (arg("--check")) fs.writeFileSync(arg("--check"), JSON.stringify(rows));
console.log(counts, `${Math.round(fs.statSync(out).size / 1024)} KB`, out);
