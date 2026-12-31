/* Formula Quest content: load, validate and build the formulas in content/library/formulas
   and the paths in content/library/formula-paths.json.

   Used by build.mjs (which writes the output) and by the tests. Beyond the shape of each
   file, the maths itself is checked by machine:
     - both sides of every relation have the same dimensions;
     - every rearranged form satisfies the original equation;
     - every "common mistake" really is wrong;
     - every derivative is checked numerically against the function;
     - every worked numeric problem can be solved from the values it gives;
     - every simulation target can be reached, and isn't met before the student starts.
   These checks catch slips. They are not an academic review: the review workflow in
   review.mjs still decides what can be published. */
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { reviewProblems, liveAs } from "./review-lib.mjs";
const katex = createRequire(import.meta.url)("../../vendor/katex/katex.min.js");

/* Maths in the text that would show as an error, or lose its end, on the page. */
export function brokenTeX(value) {
  const out = [], walk = (x) => {
    if (typeof x === "string") { for (const [, a, b] of x.matchAll(/\$\$([^$]+)\$\$|\$([^$]+)\$/g)) { const t = a || b; try { katex.renderToString(t, { throwOnError: true, strict: "ignore" }); if (/(^|[^\\])%/.test(t)) out.push(t); } catch { out.push(t); } } }
    else if (x && typeof x === "object") Object.values(x).forEach(walk);
  };
  walk(value);
  return out;
}
const M = createRequire(import.meta.url)("../../app/formula-math.js");

const KINDS = new Set(["relation", "rule"]);
const SCENES = new Set(["track", "push", "lift", "tank", "press", "pipe", "curve", "graph", "area", "wave", "spring", "circuit", "orbit", "triangle", "gas", "beaker", "bar", "bars", "chance", "ray"]);
const str = (v) => typeof v === "string" && v.trim().length > 0;
const range = ([lo, hi, step]) => { const out = []; for (let i = 0; lo + i * step <= hi + step * 1e-6; i++) out.push(+(lo + i * step).toFixed(6)); return out; };
const walk = (dir) => (fs.existsSync(dir) ? fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? walk(path.join(dir, d.name)) : d.name.endsWith(".json") ? [path.join(dir, d.name)] : [])) : []);

export const symsOf = (f) => [...f.vars.map((v) => v.s), "x"];
export const texMap = (f) => { const m = Object.fromEntries(f.vars.map((v) => [v.s, v.tex])); return (s) => m[s] || s; };
/* Constants take their value; angles are entered in degrees but evaluated in radians. */
export function envOf(f, given) {
  const env = {};
  for (const v of f.vars) { const k = v.s in given ? given[v.s] : v.const; if (k != null) env[v.s] = v.deg ? (k * Math.PI) / 180 : k; }
  for (const k of Object.keys(given)) if (!(k in env)) env[k] = given[k];
  return env;
}
export const taskMet = (task, value, inputs) => (task.out == null || (Array.isArray(task.out) ? value >= task.out[0] - 1e-9 && value <= task.out[1] + 1e-9 : Math.abs(value - task.out) <= (Math.abs(task.out) * 0.01 || 1e-6)))
  && Object.entries(task.need || {}).every(([k, [lo, hi]]) => inputs[k] >= lo - 1e-9 && inputs[k] <= hi + 1e-9);

export function checkFormula(f, { sources, topics } = {}) {
  const out = [], bad = (m) => out.push(m);
  if (f.schema !== "recalro.formula/1") bad("schema must be recalro.formula/1");
  if (!/^[a-z0-9][a-z0-9.-]*[a-z0-9]$/.test(f.id || "")) return [`invalid id ${JSON.stringify(f.id)}`];
  if (!KINDS.has(f.kind)) bad(`unknown kind ${f.kind}`);
  for (const k of ["name", "cue", "subject", "what", "why", "rhs"]) if (!str(f[k])) bad(`missing ${k}`);
  for (const k of ["vars", "where", "assume", "wrong", "problems", "further"]) if (!Array.isArray(f[k]) || !f[k].length) bad(`needs at least one entry in ${k}`);
  if (out.length) return out;
  const names = new Set();
  for (const v of f.vars) {
    if (!str(v.s) || !str(v.tex) || !str(v.name) || !str(v.about)) bad(`variable ${v.s || "?"} needs s, tex, name and about`);
    if (names.has(v.s)) bad(`variable ${v.s} is listed twice`);
    names.add(v.s);
    if (f.kind === "relation" && !M.parseUnit(v.unit)) bad(`variable ${v.s}: unknown unit "${v.unit}"`);
  }
  const syms = symsOf(f), parse = (src, what) => { try { return M.parse(src, syms); } catch (e) { bad(`${what} "${src}": ${e.message}`); return null; } };
  const rhs = parse(f.rhs, "rhs");
  if (!rhs) return out;
  if (f.topic && topics && !topics.has(f.topic)) bad(`unknown lesson topic ${f.topic}`);
  if (f.topic && topics) for (const c of f.concepts || []) if (!topics.get(f.topic)?.concepts.some((x) => x.id === c)) bad(`concept ${c} is not in ${f.topic}`);
  for (const r of f.further) if ((sources && !sources.has(r.source)) || !/^https:\/\//.test(r.url || "") || !str(r.title)) bad(`further reading "${r.title}" needs a known source, a title and an https link`);
  if (!f.worked?.q || !f.worked?.steps?.length || !f.worked?.answer) bad("worked example needs q, steps and answer");
  if (!f.compare?.options?.[f.compare.answer] || !str(f.compare.why)) bad("comparison question needs options, an answer and a reason");
  for (const w of f.wrong) {
    const t = parse(w.e, "mistake");
    if (!str(w.why)) bad(`mistake "${w.e}" needs a reason`);
    if (t && M.equivalent(t, rhs, { signed: ["x"] })) bad(`mistake "${w.e}" is actually correct`);
  }
  if (f.kind === "relation") relation(f, rhs, parse, bad); else rule(f, rhs, parse, bad);
  simulation(f, parse, bad);
  for (const t of brokenTeX([f, ...[f.lhsTex, f.rhsTex, ...f.vars.map((v) => v.tex)].filter(Boolean).map((t) => `$${t}$`)])) bad(`maths "${t}" can't be shown`);
  out.push(...reviewProblems(f));
  return out;
}

function relation(f, rhs, parse, bad) {
  const lhs = parse(f.lhs || "", "lhs"), unit = Object.fromEntries(f.vars.map((v) => [v.s, M.parseUnit(v.unit)?.d || [0, 0, 0, 0, 0, 0]]));
  if (!lhs) return;
  try { const a = M.dimsOf(lhs, (s) => unit[s]), b = M.dimsOf(rhs, (s) => unit[s]); if (a.some((x, i) => Math.abs(x - b[i]) > 1e-9)) bad("the two sides have different dimensions"); } catch (e) { bad(`dimensions: ${e.message}`); }
  const used = new Set([...M.varsIn(lhs), ...M.varsIn(rhs)]);
  for (const v of f.vars) if (!used.has(v.s)) bad(`variable ${v.s} is never used`);
  if (!f.solve?.[f.target]) bad("solve must include the target");
  const r = M.rng(11);
  for (const [sym, src] of Object.entries(f.solve || {})) {
    const t = parse(src, `solve ${sym}`);
    if (!t) continue;
    if (M.varsIn(t).has(sym)) bad(`solve ${sym} still contains ${sym}`);
    try { const d = M.dimsOf(t, (s) => unit[s]); if (d.some((x, i) => Math.abs(x - unit[sym][i]) > 1e-9)) bad(`solve ${sym}: wrong dimensions`); } catch (e) { bad(`solve ${sym}: ${e.message}`); }
    let good = 0;
    for (let i = 0; i < 600 && good < 10; i++) {
      const env = Object.fromEntries(f.vars.map((v) => [v.s, 0.4 + r() * (v.deg ? 1 : 4)]));
      env[sym] = M.evaluate(t, env);
      const a = M.evaluate(lhs, env), b = M.evaluate(rhs, env);
      if (!Number.isFinite(env[sym])) continue;
      if (!(Math.abs(a - b) <= 1e-7 * Math.max(1, Math.abs(a), Math.abs(b)))) { bad(`solve ${sym} does not satisfy the equation`); break; }
      good++;
    }
    if (good < 6) bad(`solve ${sym} could not be checked`);
  }
  for (const [sym, steps] of Object.entries(f.steps || {})) if (!f.solve?.[sym] || !(steps.length > 1)) bad(`steps for ${sym} need a solve form and at least two steps`);
  if (new Set((f.wrong || []).map((w) => w.why)).size !== (f.wrong || []).length) bad("two wrong answers share the same explanation");
  for (const p of [...f.problems, ...(f.uses || [])]) {
    const t = f.solve?.[p.find] && parse(f.solve[p.find], "solve");
    if (!t) { bad(`problem "${p.q.slice(0, 40)}": can't solve for ${p.find}`); continue; }
    const v = M.evaluate(t, envOf(f, p.given));
    if (!Number.isFinite(v)) bad(`problem "${p.q.slice(0, 40)}": not enough values given`);
    const digits = p.q.replace(/(\d)[\s,\u202f](?=\d{3}\b)/g, "$1");
    const SUP = "⁰¹²³⁴⁵⁶⁷⁸⁹", powers = [...p.q.matchAll(/(\d+\.?\d*) × 10([⁻⁰¹²³⁴⁵⁶⁷⁸⁹]+)/g)].map((m) => Number(`${m[1]}e${[...m[2]].map((c) => (c === "⁻" ? "-" : SUP.indexOf(c))).join("")}`));
    for (const [k, g] of Object.entries(p.given)) if (g !== 0 && g !== 1 && !digits.includes(String(g)) && !powers.some((x) => Math.abs(x - g) <= Math.abs(g) * 1e-9)) bad(`problem "${p.q.slice(0, 40)}": ${k} = ${g} isn't in the question`);
    if (v === 0 || (Math.abs(v) < 1e-12 && [...Object.values(p.given), ...f.vars.map((x) => x.const)].every((g) => !g || Math.abs(g) > 1e-9))) bad(`problem "${p.q.slice(0, 40)}": answer is zero`);
  }
  if (f.range) {
    const t = parse(f.solve[f.target], "solve"), at = (pick) => M.evaluate(t, envOf(f, Object.fromEntries(Object.entries(f.range).map(([k, v]) => [k, pick(range(v))]))));
    for (const v of [at((a) => a[0]), at((a) => a[a.length - 1]), at((a) => a[a.length >> 1])]) if (!Number.isFinite(v) || v === 0) bad("range gives an unusable question");
  }
}

function rule(f, rhs, parse, bad) {
  if (!str(f.lhsTex)) bad("a rule needs lhsTex");
  const c = f.check || {};
  if (c.f != null) { const a = parse(c.f, "check"), b = parse(c.ans, "check"); if (a && b && !(f.op === "int" ? M.isDerivative(b, a) : M.isDerivative(a, b))) bad(`the rule fails its ${f.op === "int" ? "integral" : "derivative"} check`); if (b && c.ans !== "0" && !M.equivalent(b, rhs, { signed: ["x"] })) bad("check doesn't match the rule"); }
  else if (c.of) {
    // Try the general rule on several pairs of functions.
    const at = (u, v) => { for (const x of [0.4, 0.9, 1.7]) { const P = (s) => M.parse(s, ["x"]), U = P(u), V = P(v); const env = { x, u: M.evaluate(U, { x }), v: M.evaluate(V, { x }), du: M.derivative(U, "x", { x }), dv: M.derivative(V, "x", { x }) }; const want = M.derivative(P(c.of.replace("u", `(${u})`).replace(/v$/, `(${v})`)), "x", { x }); if (Math.abs(M.evaluate(rhs, env) - want) > 1e-5 * Math.max(1, Math.abs(want))) return false; } return true; };
    if (![["x^2+1", "sin(x)+2"], ["cos(x)", "x^3+1"], ["exp(x)", "x+3"]].every(([u, v]) => at(u, v))) bad("the rule fails its derivative check");
  } else if (c.chain) { if (!M.equivalent(rhs, M.parse("yu*ux", ["yu", "ux"]))) bad("the chain rule must be the product of the two rates"); }
  else if (c.parts) {
    // u*v - W must have the derivative u*dv, where W is any antiderivative of v*du.
    if (!["x", "x^2+1", "sin(x)"].every((u) => ["exp(x)", "x^3", "cos(x)"].every((v) => [0.5, 1.2].every((x) => { const P = (s) => M.parse(s, ["x"]), at = (s) => M.evaluate(P(s), { x }), du = M.derivative(P(u), "x", { x }), dv = M.derivative(P(v), "x", { x }); const e = 1e-4, g = (d) => M.evaluate(rhs, { u: M.evaluate(P(u), { x: x + d }), v: M.evaluate(P(v), { x: x + d }), W: at(v) * du * d }); return Math.abs((g(e) - g(-e)) / (2 * e) - at(u) * dv) < 1e-3 * Math.max(1, Math.abs(at(u) * dv)); })))) bad("the rule fails its integration-by-parts check");
  } else bad("a rule needs a derivative or integral check");
  for (const p of f.problems) { const a = parse(p.f, "problem"), b = parse(p.ans, "answer"); if (a && b && !(f.op === "int" ? M.isDerivative(b, a) : M.isDerivative(a, b))) bad(`"${p.ans}" is not the ${f.op === "int" ? "integral" : "derivative"} of "${p.f}"`); if (!p.steps?.length) bad(`problem "${p.f}" needs steps`); }
}

function simulation(f, parse, bad) {
  const s = f.sim;
  if (!s) return bad("needs a simulation");
  if (!SCENES.has(s.scene)) bad(`unknown scene ${s.scene}`);
  const flat = s.scene === "curve" || s.scene === "area";
  for (const [role, sym] of Object.entries(s.map || {})) if (!f.vars.some((v) => v.s === sym)) bad(`simulation part ${role} uses unknown symbol ${sym}`);
  if (!str(s.look) || !s.tasks?.length) bad("the simulation needs look and tasks");
  const t = flat ? null : f.solve?.[s.out] && parse(f.solve[s.out], "sim");
  if (!flat && !t) return bad(`simulation output ${s.out} has no solve form`);
  if (flat) { let g; try { g = M.parse(s.f, [...Object.keys(s.inputs), "x"]); const d = M.parse(s.df, [...Object.keys(s.inputs), "x"]); if (!(s.scene === "area" ? M.isDerivative(d, g) : M.isDerivative(g, d))) bad(`the simulation's ${s.scene === "area" ? "area" : "slope"} is wrong`); } catch (e) { bad(`simulation: ${e.message}`); return; } }
  const tree = flat ? M.parse(s.df, [...Object.keys(s.inputs), "x"]) : t;
  const keys = Object.keys(s.inputs), lists = keys.map((k) => range(s.inputs[k]));
  const val = (inp) => { const y = M.evaluate(tree, flat ? inp : envOf(f, { ...(s.fixed || {}), ...inp })); return !flat && f.vars.find((v) => v.s === s.out)?.deg ? (y * 180) / Math.PI : y; };
  const start = Object.fromEntries(keys.map((k) => [k, s.inputs[k][3]]));
  keys.forEach((k, i) => { if (!lists[i].some((v) => Math.abs(v - start[k]) < 1e-6)) bad(`simulation start value for ${k} isn't on its scale`); });
  if (!Number.isFinite(val(start))) bad("the simulation has no value at its start");
  if (taskMet(s.tasks[0], val(start), start)) bad("the first simulation task is already done at the start");
  const idx = keys.map(() => 0), left = new Set(s.tasks);
  for (;;) {
    const inp = Object.fromEntries(keys.map((k, i) => [k, lists[i][idx[i]]])), v = val(inp);
    for (const task of left) if (Number.isFinite(v) && taskMet(task, v, inp)) left.delete(task);
    if (!left.size) break;
    let i = 0; while (i < idx.length && ++idx[i] >= lists[i].length) idx[i++] = 0;
    if (i >= idx.length) break;
  }
  for (const task of left) bad(`simulation task can't be reached: ${task.label || JSON.stringify(task.out)}`);
}

/* Load and check everything. Returns { formulas:Map, paths, errors:[{file,msg}] }. */
export function loadFormulas(SRC, refs = {}) {
  const formulas = new Map(), files = new Map(), errors = [];
  for (const file of walk(path.join(SRC, "formulas"))) {
    let f; try { f = JSON.parse(fs.readFileSync(file, "utf8")); } catch (e) { errors.push({ file, msg: `invalid JSON (${e.message})` }); continue; }
    for (const msg of checkFormula(f, refs)) errors.push({ file, msg });
    if (formulas.has(f.id)) errors.push({ file, msg: `duplicate formula id ${f.id}` });
    formulas.set(f.id, f); files.set(f.id, file);
  }
  for (const f of formulas.values()) for (const r of f.related || []) if (!formulas.has(r)) errors.push({ file: files.get(f.id), msg: `unknown related formula ${r}` });
  const pathFile = path.join(SRC, "formula-paths.json");
  const doc = fs.existsSync(pathFile) ? JSON.parse(fs.readFileSync(pathFile, "utf8")) : { paths: [] };
  const seen = new Set(), units = new Set();
  for (const p of doc.paths) {
    for (const k of ["id", "subject", "subjectTitle", "section", "description"]) if (!str(p[k])) errors.push({ file: pathFile, msg: `path ${p.id}: missing ${k}` });
    const here = new Set();
    for (const u of p.units || []) {
      if (units.has(u.id)) errors.push({ file: pathFile, msg: `duplicate unit ${u.id}` }); units.add(u.id);
      if (!str(u.title) || !str(u.goal) || !u.formulas?.length) errors.push({ file: pathFile, msg: `unit ${u.id} needs title, goal and formulas` });
      if (u.sim && !u.formulas.includes(u.sim)) errors.push({ file: pathFile, msg: `unit ${u.id}: simulation formula isn't in the unit` });
      for (const id of u.formulas || []) {
        if (!formulas.has(id)) errors.push({ file: pathFile, msg: `unit ${u.id}: unknown formula ${id}` });
        // One formula can belong to several paths (shared progress), but only once in each.
        if (here.has(id)) errors.push({ file: pathFile, msg: `formula ${id} is twice in ${p.id}` }); here.add(id); seen.add(id);
      }
    }
  }
  for (const id of formulas.keys()) if (!seen.has(id)) errors.push({ file: files.get(id), msg: "formula isn't in any path" });
  return { formulas, paths: doc.paths, errors };
}

/* Output for the browser. Only published formulas unless drafts are asked for. */
const GREEK = { alpha: "α", beta: "β", gamma: "γ", delta: "δ", varepsilon: "ε", eta: "η", theta: "θ", lambda: "λ", mu: "μ", rho: "ρ", sigma: "σ", tau: "τ", omega: "ω", Phi: "Φ", phi: "φ", Pi: "Π" };
/* Greek letters a student might type, matched to this formula's own symbols. */
const greekOf = (f) => { const o = {}; for (const v of f.vars) { const g = GREEK[(v.tex.match(/^\\(?:Delta ?\\)?([A-Za-z]+)(?:_\w+)?$/) || [])[1]]; if (g && !o[g]) o[g] = v.s; } return Object.keys(o).length ? { greek: o } : {}; };
export function buildFormulas({ formulas, paths }, { drafts = false, pastqMap = {} } = {}) {
  const show = (id) => { const s = formulas.get(id)?.review.state; return drafts ? s && s !== "archived" : !!s && !!liveAs(formulas.get(id)); };
  const shown = (f) => ({ state: drafts ? f.review.state : liveAs(f), version: f.review.version });
  const outPaths = [], index = {}, bundles = new Map(), book = {};
  for (const p of paths) {
    const units = p.units.map((u) => ({ ...u, formulas: u.formulas.filter(show) })).filter((u) => u.formulas.length).map((u) => ({ ...u, sim: u.formulas.includes(u.sim) ? u.sim : null }));
    if (!units.length) continue;
    outPaths.push({ ...p, units });
    const list = units.flatMap((u) => u.formulas.map((id) => {
      const f = formulas.get(id), { review, schema, check, ...rest } = f, tex = texMap(f), syms = symsOf(f), t = (s) => M.toTex(M.parse(s, syms), tex);
      const full = `${f.lhsTex || t(f.lhs)} = ${f.rhsTex || t(f.rhs)}`;
      const hasUnits = f.kind === "relation" && f.vars.some((v) => v.unit), skills = ["recall", "variables", ...(hasUnits ? ["units"] : []), ...(Object.keys(f.steps || {}).length ? ["rearrange"] : []), "apply"];
      // A shared formula keeps its first path as home, and can bring an example from each path it appears in.
      const own = (f.uses || []).filter((x) => x.path === p.id).map(({ path: _, ...x }) => x), others = (f.uses || []).filter((x) => x.path !== p.id).map(({ path: _, ...x }) => x);
      if (own.length || others.length) rest.problems = [...own, ...f.problems, ...others];
      delete rest.uses;
      if (index[id]) index[id].also = [...(index[id].also || []), p.id];
      book[id] ||= { syms: f.vars.map((v) => v.s), solve: Object.fromEntries(Object.entries(f.solve || {})), forms: [`${f.lhs || ""}=${f.rhs}`, ...Object.entries(f.solve || {}).map(([s, e]) => `${s}=${e}`)], names: f.vars.map((v) => v.name).join(" "), ...greekOf(f) };
      index[id] ||= { id, name: f.name, tex: full, cue: f.cue, category: f.category, kind: f.kind, subject: p.subject, path: p.id, unit: u.id, topic: f.topic, concepts: f.concepts, skills, related: (f.related || []).filter(show), what: f.what, review: shown(f) };
      return { ...rest, tex: full, skills, related: (f.related || []).filter(show), review: shown(f) };
    }));
    bundles.set(p.id, { schema: "recalro.formula-path/1", id: p.id, formulas: list });
  }
  const docs = Object.values(index).map((f) => ({ id: `quest:${f.id}`, kind: "formula", quest: f.id, topic: null, subject: f.subject, title: f.name, aliases: [`${f.name} formula`, f.cue], formula: f.tex, snippet: "", text: f.what }));
  const pastq = Object.fromEntries(Object.entries(pastqMap).map(([k, ids]) => [k, ids.filter((id) => index[id])]).filter(([, ids]) => ids.length));
  return { index: { schema: "recalro.formulas/1", paths: outPaths, formulas: index, pastq }, bundles, docs, book: { schema: "recalro.formula-book/1", formulas: book } };
}
