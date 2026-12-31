/* The working shown under every numeric question must be readable maths: whole fractions, brackets round powers of ten, no gaps inside decimals. */
const test = require("node:test"), assert = require("node:assert"), fs = require("node:fs"), path = require("node:path");
const Z = require("../app/formula-quiz.js"), katex = require("../vendor/katex/katex.min.js"), M = require("../app/formula-math.js");
const DIR = path.join(__dirname, "../content/library/formulas");
const all = fs.readdirSync(DIR).flatMap((s) => fs.readdirSync(path.join(DIR, s)).map((f) => JSON.parse(fs.readFileSync(path.join(DIR, s, f), "utf8"))));
const group = (s, i) => { if (s[i] !== "{") return -1; let d = 0; for (; i < s.length; i++) { d += s[i] === "{" ? 1 : s[i] === "}" ? -1 : 0; if (!d) return i + 1; } return -1; };
const broken = (text) => [...text.matchAll(/\$([^$]+)\$/g)].map((m) => m[1]).filter((t) => {
  for (let i = t.indexOf("\\frac"); i >= 0; i = t.indexOf("\\frac", i + 1)) { const a = group(t, i + 5); if (a < 0 || group(t, a) < 0) return true; }
  if (/\d\.\d*\\,\d|10\^\{-?\d+\}\}\^/.test(t)) return true;
  try { katex.renderToString(t, { throwOnError: true, strict: "ignore" }); return false; } catch { return true; }
});
test("worked examples and the working under questions display properly", () => {
  const out = new Set(); let n = 0;
  for (const f of all) {
    for (const s of [...f.worked.steps, f.worked.answer]) broken(s).forEach((t) => out.add(`${f.id} worked: ${t}`));
    const syms = f.vars.map((v) => v.s), skills = ["recall", "apply", "rearrange"], tex = f.lhsTex || "";
    const g = { ...f, skills, tex: `${tex || (f.lhs && M.toTex(M.parse(f.lhs, syms), (s) => f.vars.find((v) => v.s === s)?.tex || s))} = ${f.rhsTex || M.toTex(M.parse(f.rhs, [...syms, "x"]), (s) => f.vars.find((v) => v.s === s)?.tex || s)}` };
    const map = new Map([[f.id, g]]);
    for (let seed = 1; seed <= 6; seed++) for (const spec of Z.plan("calcs", [g], seed, { limit: 6 })) { const q = Z.build(spec, map); if (q.kind !== "number") continue; n++; for (const s of [q.explain, `$${q.answerTex}$`]) broken(s).forEach((t) => out.add(`${f.id}: ${t}`)); }
  }
  assert.ok(n > 2000, `only ${n} questions`);
  assert.deepEqual([...out], []);
});
test("very small quantities are shown and marked, not rounded to zero", () => {
  assert.equal(M.show(6.63e-34, 6), "6.63 × 10^-34");
  assert.equal(M.gradeNumber("0", 3.3e-19, "J").ok, false);
  assert.equal(M.gradeNumber("1e-20", 3.3e-19, "J").ok, false);
  assert.equal(M.gradeNumber("3.3e-19 J", 3.315e-19, "J").ok, true);
  assert.equal(M.evaluate(M.parse("cos(q)", ["q"]), { q: Math.PI / 2 }), 0);
  assert.equal(M.evaluate(M.parse("a-b-c", ["a", "b", "c"]), { a: 0.3, b: 0.2, c: 0.1 }), 0);
});
