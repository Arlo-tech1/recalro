/* ==========================================================================
   Formula Quest questions. Pure functions, no page access:

     plan(kind, formulas, seed, opts) -> list of small specs {f, type, skill, seed}
     build(spec, formulas)            -> a full question
     grade(question, value)           -> { ok, why, title }

   A question is rebuilt from its spec, so an unfinished session can be saved as a
   short list and continues exactly where it stopped. Every answer is worked out from
   the formula record; wrong options come from its reviewed list of common mistakes.
   ========================================================================== */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("./formula-math.js"));
  else root.RecalroFormulaQuiz = factory(root.RecalroFormulaMath);
})(typeof self !== "undefined" ? self : this, function (M) {
  "use strict";
  const syms = (f) => [...f.vars.map((v) => v.s), "x"];
  const texOf = (f) => { const m = Object.fromEntries(f.vars.map((v) => [v.s, v.tex])); return (s) => m[s] || s; };
  const parse = (f, src) => M.parse(src, syms(f));
  const tex = (f, src) => M.toTex(parse(f, src), texOf(f));
  const lhsTex = (f) => f.lhsTex || tex(f, f.lhs);
  const V = (f, s) => f.vars.find((v) => v.s === s);
  const shuffle = (list, r) => { const a = [...list]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const pick = (list, r) => list[Math.floor(r() * list.length)];
  const uniq = (list, key) => { const seen = new Set(); return list.filter((x) => { const k = key(x); return seen.has(k) ? false : seen.add(k); }); };
  const same = (f, a, b) => { try { return M.equivalent(parse(f, a), parse(f, b), { signed: ["x"] }); } catch { return false; } };
  const env = (f, given) => { const e = {}; for (const v of f.vars) { const k = v.s in given ? given[v.s] : v.const; if (k != null) e[v.s] = v.deg ? (k * Math.PI) / 180 : k; } return e; };
  const value = (f, given, find) => { const v = M.evaluate(parse(f, f.solve[find]), env(f, given)); return V(f, find).deg ? (v * 180) / Math.PI : v; };
  const exact = (n) => num(n, 6); // constants are never rounded for display
  const num = (n, places = 4) => M.show(n, places).replace(/ × 10\^(-?\d+)/, (_, e) => ` \\times 10^{${e}}`).replace(/(?<![\d.])(\d{2,3})(\d{3})\b/, "$1\\,$2");
  const unitTex = (u) => (u === "°" ? "°" : u === "%" ? "\\%" : u ? `\\text{ ${u}}` : "");

  const UNIT_POOLS = {
    physics: ["m/s", "m/s²", "N", "J", "W", "Pa", "kg", "s", "m", "V", "A", "Ω", "C", "T", "Hz", "K"],
    engineering: ["m/s", "N", "J", "W", "Pa", "kg/m³", "N·m", "m²", "m³/s", "K", "W/(m·K)", "V", "Ω", "rad/s", "s"],
    chemistry: ["mol", "mol/L", "g/mol", "J/mol", "J/K", "K", "Pa", "L", "V", "C", "s⁻¹", "kg"],
    mathematics: ["m", "m²", "m³", "s", "s⁻¹", "K"],
  };
  /* ---------- Question types ---------- */
  const TYPES = {
    /* Pick the right formula */
    choose(f, r) {
      const right = f.rhs, wrong = shuffle(f.wrong, r).slice(0, 3);
      const options = shuffle([{ e: right, ok: true }, ...wrong], r);
      return { skill: "recall", kind: "options", prompt: `Which one is the formula for ${f.cue}?`, options: options.map((o) => ({ html: `$${lhsTex(f)} = ${tex(f, o.e)}$`, ok: !!o.ok, why: o.why })), hint: f.what, explain: `$${f.tex}$. ${f.what}` };
    },
    /* One symbol is blanked out */
    missing(f, r) {
      const tree = parse(f, f.rhs), used = [...M.varsIn(tree)];
      if (!used.length || f.noBuild) return TYPES.choose(f, r);
      const s = pick(used, r), blank = M.toTex(tree, (v) => (v === s ? "\\boxed{\\,?\\,}" : texOf(f)(v)));
      const others = shuffle([...f.vars.map((v) => v.s).filter((v) => v !== s), ...(f.vars.length < 4 ? ["x", "n", "k"].filter((k) => !f.vars.some((v) => v.s === k) && k !== s) : [])], r).slice(0, 3);
      return { skill: "recall", kind: "options", compact: true, prompt: `Which symbol completes the formula for ${f.cue}?`, show: `${lhsTex(f)} = ${blank}`, options: shuffle([s, ...others], r).map((o) => ({ html: `$${texOf(f)(o)}$`, say: V(f, o)?.name || o, ok: o === s, why: V(f, o) ? `$${V(f, o).tex}$ is the ${V(f, o).name}. The gap needs the ${V(f, s)?.name || s}.` : `$${o}$ isn't part of this formula.` })), hint: V(f, s) ? `The missing symbol stands for the ${V(f, s).name}.` : f.what, explain: `$${f.tex}$` };
    },
    /* Rebuild the whole right-hand side */
    build(f, r) { return f.noBuild ? TYPES.choose(f, r) : builder(f, r, { skill: "recall", built: true, target: f.rhs, lhs: lhsTex(f), prompt: `Build the formula for ${f.cue}.`, hint: f.what, explain: `$${f.tex}$` }); },
    /* See it, hide it, rebuild it */
    memory(f, r) { return f.noBuild ? TYPES.choose(f, r) : { ...TYPES.build(f, r), type: "memory", peek: f.tex, prompt: "Take a good look, then hide it and build it from memory." }; },
    /* What is wrong with this student's formula? */
    mistake(f, r) {
      const w = pick(f.wrong, r), others = shuffle(f.wrong.filter((x) => x !== w), r).slice(0, 2);
      const options = shuffle([{ t: w.why, ok: true }, ...others.map((o) => ({ t: o.why }))], r);
      if (options.length < 2) options.push({ t: "Nothing is wrong. The formula is correct." });
      return { skill: "recall", kind: "options", long: true, prompt: "A student wrote this from memory. What went wrong?", show: `${lhsTex(f)} = ${tex(f, w.e)}`, showBad: true, options: options.map((o) => ({ html: o.t, ok: !!o.ok, why: "That comment describes a different mistake. Compare each part with the correct formula." })), hint: `Compare it with what you know: ${f.what.charAt(0).toLowerCase()}${f.what.slice(1)}`, explain: `The correct formula is $${f.tex}$. ${w.why}` };
    },
    match(f, r) {
      const vars = shuffle(f.vars, r).slice(0, 4);
      if (vars.length < 2) return TYPES.meaning(f, r);
      return { skill: "variables", kind: "match", prompt: "Match each symbol to what it means.", left: vars.map((v) => ({ id: v.s, html: `$${v.tex}$`, say: v.tex })), right: shuffle(vars, r).map((v) => ({ id: v.s, html: v.name })), hint: "Start with the ones you're sure of.", explain: vars.map((v) => `$${v.tex}$ is the ${v.name}.`).join(" ") };
    },
    /* For formulas with one symbol: what does the result tell you? */
    meaning(f, r) {
      const options = shuffle([{ t: f.what, ok: true }, ...(f.op === "int" ? [{ t: "It gives the slope of the curve at that point." }, { t: "It gives the largest value the function reaches." }] : f.kind === "rule" ? [{ t: "It gives the area between the curve and the x-axis." }, { t: "It gives the height of the curve at that point." }] : f.wrong.map((w) => ({ t: w.why })))], r);
      return { skill: "variables", kind: "options", long: true, prompt: `What does this tell you?`, show: f.tex, options: options.map((o) => ({ html: o.t, ok: !!o.ok, why: f.op === "int" ? "An integral undoes a derivative and adds up area." : f.kind === "rule" ? "A derivative is about slope: how fast the function changes." : "Read the formula again and say it in words." })), hint: f.op === "int" ? "Think about what differentiating the answer would give." : f.kind === "rule" ? "Think about what a derivative measures." : f.why, explain: f.what };
    },
    units(f, r) {
      const withUnits = uniq(shuffle(f.vars.filter((v) => v.unit), r), (v) => v.unit).slice(0, 4);
      if (withUnits.length < 2) return TYPES.match(f, r);
      return { skill: "units", kind: "match", prompt: "Match each quantity to its unit.", left: withUnits.map((v) => ({ id: v.s, html: `${cap(v.name)}, $${v.tex}$`, say: v.name })), right: shuffle(withUnits, r).map((v) => ({ id: v.s, html: v.unit })), hint: "Use the formula to work out any unit you've forgotten.", explain: withUnits.map((v) => `${cap(v.name)} is measured in ${v.unit}.`).join(" ") };
    },
    unit(f, r) {
      const v = pick(f.vars.filter((x) => x.unit), r);
      if (!v) return TYPES.match(f, r);
      const pool = (UNIT_POOLS[f.subject] || UNIT_POOLS.physics).filter((u) => { const a = M.parseUnit(u), b = M.parseUnit(v.unit); return u !== v.unit && !(a && b && M.sameDims(a, b)); });
      return { skill: "units", kind: "options", compact: true, prompt: `What is the SI unit of ${v.name}, $${v.tex}$?`, options: shuffle([v.unit, ...shuffle(pool, r).slice(0, 3)], r).map((u) => ({ html: u, ok: u === v.unit, why: `${cap(v.name)} is measured in ${v.unit}.` })), hint: v.about, explain: `${cap(v.name)} is measured in ${v.unit}. ${v.about}` };
    },
    /* Put the steps of a rearrangement in order */
    steps(f, r) {
      const s = pick(Object.keys(f.steps || {}).filter((k) => f.steps[k].length > 2), r);
      if (!s) return TYPES.rearrange(f, r);
      const list = f.steps[s].map((t, i) => ({ id: String(i), html: t }));
      let mixed = shuffle(list.slice(1), r);
      if (mixed.every((x, i) => x.id === list[i + 1].id)) mixed = [...mixed.slice(1), mixed[0]];
      return { skill: "rearrange", kind: "order", prompt: `Put the steps in order to make $${V(f, s).tex}$ the subject.`, first: list[0].html, items: mixed, order: list.slice(1).map((x) => x.id), hint: "Undo one operation at a time, and do the same thing to both sides.", explain: f.steps[s].join(" ") };
    },
    /* Build a rearranged form */
    rearrange(f, r) {
      const s = pick(Object.keys(f.steps || {}), r);
      if (!s) return TYPES.build(f, r);
      return builder(f, r, { skill: "rearrange", target: f.solve[s], lhs: V(f, s).tex, subject: s, prompt: `Make $${V(f, s).tex}$ the subject.`, show: f.tex, hint: f.steps[s][1], explain: f.steps[s].join(" ") });
    },
    /* A numeric problem written by hand */
    problem(f, r, spec) {
      const p = f.problems[(spec.n ?? Math.floor(r() * f.problems.length)) % f.problems.length];
      if (f.kind === "rule") return derive(f, r, p);
      return numeric(f, p.q, p.given, p.find);
    },
    /* A numeric problem made from the formula's checked ranges */
    calc(f, r, spec) {
      if (f.kind === "rule" || !f.range) return TYPES.problem(f, r, spec);
      const given = {};
      for (const [k, [lo, hi, st]] of Object.entries(f.range)) given[k] = +(lo + Math.floor(r() * (Math.round((hi - lo) / st) + 1)) * st).toFixed(6);
      const list = Object.keys(given).map((k) => { const v = V(f, k); return `$${v.tex} = ${num(given[k])}${unitTex(v.unit)}$`; }), c = f.vars.filter((v) => v.const != null).map((v) => `$${v.tex} = ${exact(v.const)}${unitTex(v.unit)}$`);
      const t = V(f, f.target);
      return numeric(f, `Find the ${t.name}, $${t.tex}$, when ${join([...list, ...c])}.`, given, f.target);
    },
    compare(f, r) {
      const order = shuffle(f.compare.options.map((_, i) => i), r);
      return { skill: "apply", kind: "options", long: true, prompt: f.compare.q, options: order.map((i) => ({ html: f.compare.options[i], ok: i === f.compare.answer, why: f.compare.why })), hint: `Use $${f.tex}$ and think about what changes.`, explain: f.compare.why };
    },
  };
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  const join = (a) => (a.length < 2 ? a.join("") : `${a.slice(0, -1).join(", ")} and ${a[a.length - 1]}`);

  /* Symbols and operators the student may need, plus a few believable extras. */
  function builder(f, r, q) {
    const need = parse(f, q.target), used = [...M.varsIn(need)], fns = new Set(), nums = new Set();
    let root = false, pi = false;
    (function walk(e) {
      if (!e) return;
      if (e.n != null) nums.add(String(e.n)); if (e.v === "pi") pi = true;
      if (e.fn === "sqrt") root = true; else if (e.fn) fns.add(e.fn);
      [e.a, e.b, e.neg].forEach(walk);
    })(need);
    const extra = shuffle(f.vars.map((v) => v.s).filter((s) => !used.includes(s) && s !== q.subject && !(q.skill === "recall" && s === f.target)), r).slice(0, 2);
    const spare = used.length + extra.length < 3 ? shuffle(["t", "k", "h", "c", "w"].filter((s) => !f.vars.some((v) => v.s === s)), r).slice(0, 3 - used.length - extra.length) : [];
    if (f.kind === "rule" && [...fns].some((n) => /sin|cos|tan|sec/.test(n))) ["sin", "cos", "sec"].forEach((n) => fns.add(n));
    nums.add("2");
    const symbols = shuffle([...used, ...extra, ...spare], r).map((s) => ({ s, tex: texOf(f)(s), name: V(f, s)?.name || s }));
    if (pi) symbols.push({ s: "pi", tex: "\\pi", name: "pi" });
    return { type: "build", kind: "build", ...q, keys: { symbols, nums: [...nums].sort((a, b) => a - b), ops: ["+", "-", "*"], fns: [...fns], frac: true, pow: true, root: root || q.skill === "rearrange", par: true, digits: !!q.digits }, answerTex: `${q.lhs} = ${tex(f, q.target)}` };
  }
  function derive(f, r, p) {
    const shown = p.fTex || M.toTex(M.parse(p.f, ["x"])), given = M.parse(p.f, ["x"]), fns = [...new Set([...`${p.ans} ${p.f}`.matchAll(/sin|cos|tan|sec|ln|exp/g)].map((m) => m[0]))];
    const int = f.op === "int", lhs = int ? `\\int ${M.parse(p.f, ["x"]).op === "+" || M.parse(p.f, ["x"]).op === "-" ? `\\left(${shown}\\right)` : shown}\\,dx` : "\\frac{dy}{dx}";
    return { type: "derive", int, kind: "build", skill: "apply", prompt: int ? `Integrate $${shown}$ with respect to $x$. You can leave out the constant $C$.` : `Differentiate $${shown}$ with respect to $x$.`, lhs, target: p.ans, answerTex: `${lhs} = ${M.toTex(M.parse(p.ans, ["x"]))}${int ? " + C" : ""}`, given: p.f, hint: `Use the ${f.name.toLowerCase()}: $${f.tex}$`, explain: p.steps.join(" "), steps: p.steps,
      keys: { symbols: [{ s: "x", tex: "x", name: "x" }, ...(int ? [{ s: "C", tex: "C", name: "constant" }] : [])], nums: [], ops: ["+", "-", "*"], fns: fns.length ? [...new Set([...fns, ...(fns.some((n) => /sin|cos|tan|sec/.test(n)) ? ["sin", "cos"] : ["ln", "exp"])])] : [], frac: true, pow: true, root: false, par: true, digits: true }, hasGiven: M.varsIn(given).size > 0 };
  }
  function numeric(f, q, given, find) {
    const v = V(f, find), ans = value(f, given, find), sub = f.vars.filter((x) => x.s in given || x.const != null);
    const plug = M.toTex(parse(f, f.solve[find]), (s) => { const k = given[s] ?? V(f, s)?.const; return k == null ? s : !(s in given) ? `{${exact(k)}}` : V(f, s).deg ? `${k}°` : k < 0 ? `(${num(k)})` : `{${num(k)}}`; });
    const steps = [`Write down what you know: ${join(sub.map((x) => `$${x.tex} = ${x.s in given ? num(given[x.s]) : exact(x.const)}${unitTex(x.unit)}$`))}.`, find === f.target ? `Use $${f.lhs === f.target ? f.tex : `${v.tex} = ${tex(f, f.solve[find])}`}$.` : `Rearrange for $${v.tex}$: $${v.tex} = ${tex(f, f.solve[find])}$.`, `Substitute the values: $${v.tex} = ${times(plug)}$.`];
    return { type: "numeric", kind: "number", skill: "apply", prompt: q, answer: ans, unit: v.unit, sym: v.tex, find, given, answerTex: `${v.tex} ${Math.abs(Number(ans.toPrecision(4)) - ans) > 1e-9 * Math.abs(ans) ? "\\approx" : "="} ${num(ans)}${unitTex(v.unit)}`, hint: `Start from $${f.tex}$${find === f.target ? "" : `, then make $${v.tex}$ the subject`}.`, explain: steps.join(" "), steps };
  }
  /* A times sign can land between the two halves of a fraction: take it out again, however deep the top is. */
  const closeFrac = (s) => { for (let at = s.indexOf("\\frac{"); at >= 0; at = s.indexOf("\\frac{", at + 1)) { let d = 0, i = at + 5; do { d += s[i] === "{" ? 1 : s[i] === "}" ? -1 : 0; i++; } while (d && i < s.length); if (s.startsWith(" \\times {", i)) s = s.slice(0, i) + s.slice(i + 8); } return s; };
  /* 3{5} would read as thirty-five, so put a times sign between substituted numbers. */
  const times = (s) => { let t = s, p; do { p = t; t = t.replace(/(\}|\)|°|\d)(\\,)?(\{\d|\(|\\cos|\\sqrt)/g, (m, a, b, c) => `${a} \\times ${c}`).replace(/(\\right\))(\{\d)/g, "$1 \\times $2"); } while (t !== p); return closeFrac(t).replace(/\\pi (?=\{\d)/g, "\\pi \\times ").replace(/\\sqrt \\times/g, "\\sqrt").replace(/\{([\d.\\,]+ \\times 10\^\{-?\d+\})\}\^/g, "\\left($1\\right)^").replace(/\^ \\times /g, "^"); };

  function build(spec, formulas) {
    const f = formulas.get(spec.f), r = M.rng(spec.seed), q = TYPES[spec.type](f, r, spec);
    return { type: spec.type, ...q, ...(q.type && spec.type !== "memory" ? { type: q.type } : {}), spec, f, item: `${f.id}:${spec.type}:${spec.seed % 100000}${spec.n != null ? `:${spec.n}` : ""}` };
  }

  /* ---------- Marking ---------- */
  function grade(q, v) {
    const f = q.f;
    if (q.kind === "options") { const o = q.options[v]; return o.ok ? { ok: true } : { ok: false, why: o.why }; }
    if (q.kind === "match") { const bad = q.left.filter((l) => v[l.id] !== l.id); return bad.length ? { ok: false, why: `${bad.length === 1 ? "One pair is" : `${bad.length} pairs are`} wrong.`, bad: bad.map((b) => b.id) } : { ok: true }; }
    if (q.kind === "order") { const i = v.findIndex((id, k) => id !== q.order[k]); return i < 0 ? { ok: true } : { ok: false, why: `Step ${i + 2} is where it goes wrong. Each step must follow from the one before.` }; }
    if (q.kind === "number") {
      const g = M.gradeNumber(v, q.answer, q.unit, { rel: f.tol || 0.01, diff: !!V(f, q.find).diff });
      if (g.ok) return { ok: true };
      const names = { unit: `The unit doesn't fit. ${cap(V(f, q.find).name)} is measured in ${q.unit}.`, sign: "The size is right but the sign is wrong. Check which direction is positive.", size: "The digits are right but the size is off by a power of ten. Check your unit conversions." };
      if (g.reason === "number") return { ok: null, why: "Type a number, for example 12.5 or 3 × 10^4." };
      return { ok: false, why: names[g.reason] || slip(f, q, g.value) || "The method or the arithmetic has slipped. Follow the working below and compare." };
    }
    let t;
    try { t = M.parse(v, q.type === "derive" ? ["x", "C"] : syms(f).concat(q.keys.symbols.map((s) => s.s))); } catch (e) { return { ok: null, why: e.message === "Nothing entered yet" ? "Build your answer first." : `${e.message}. Finish the expression, then check it.` }; }
    const target = q.type === "derive" ? M.parse(q.target, ["x"]) : parse(f, q.target);
    if (q.int) {
      if (M.isDerivative(t, M.parse(q.given, ["x"]))) return { ok: true };
      if (M.equivalent(t, M.parse(q.given, ["x"]), { signed: ["x"] })) return { ok: false, why: "That is the original function. Integrate it." };
      return { ok: false, why: M.isDerivative({ neg: t }, M.parse(q.given, ["x"])) ? "Only the sign is wrong. Differentiate your answer to see it." : "Differentiate your answer: it should give back the function you started with." };
    }
    if (M.equivalent(t, target, { signed: ["x"] })) return { ok: true };
    if (q.type === "derive") {
      if (M.equivalent(t, M.parse(q.given, ["x"]), { signed: ["x"] })) return { ok: false, why: "That is the original function. Differentiate it." };
      const neg = M.equivalent({ neg: t }, target, { signed: ["x"] });
      return { ok: false, why: neg ? "Only the sign is wrong." : "Compare your answer with the steps below to find where it changes." };
    }
    if (M.equivalent({ neg: t }, target, { signed: ["x"] })) return { ok: false, why: "Only the sign is wrong. Check the order of the subtraction." };
    if (q.skill === "recall") { const w = f.wrong.find((x) => same2(t, parse(f, x.e))); if (w) return { ok: false, why: w.why }; }
    if (q.skill === "rearrange") {
      const other = Object.entries(f.solve).find(([k, e]) => k !== q.subject && same2(t, parse(f, e)));
      if (M.varsIn(t).has(q.subject)) return { ok: false, why: `The symbol you're solving for is still on this side. Get it on its own.` };
      if (other) return { ok: false, why: `That makes $${V(f, other[0]).tex}$ the subject instead.` };
      if (same2({ op: "/", a: { n: 1 }, b: t }, target)) return { ok: false, why: "Your answer is upside down." };
    }
    const have = M.varsIn(t), want = M.varsIn(target), miss = [...want].filter((s) => !have.has(s)), more = [...have].filter((s) => !want.has(s));
    if (miss.length) return { ok: false, why: `${join(miss.map((s) => `$${texOf(f)(s)}$`))} ${miss.length === 1 ? "is" : "are"} missing.` };
    if (more.length) return { ok: false, why: `${join(more.map((s) => `$${texOf(f)(s)}$`))} ${more.length === 1 ? "doesn't" : "don't"} belong here.` };
    return { ok: false, why: "You have the right symbols, but they're combined in a different way." };
  }
  const same2 = (a, b) => { try { return M.equivalent(a, b, { signed: ["x"] }); } catch { return false; } };
  /* Did the student use one of the known wrong formulas? Say which mistake it was. */
  function slip(f, q, v) {
    if (q.find !== f.target || f.lhs !== f.target) return "";
    for (const w of f.wrong) { const x = M.evaluate(parse(f, w.e), env(f, q.given)); if (Number.isFinite(x) && Math.abs(x - v) <= (Math.abs(x) * 0.01 || 1e-9)) return w.why; }
    return "";
  }

  /* ---------- Sessions ---------- */
  function plan(kind, fs, seed, { weakest = {}, limit, level } = {}) {
    const r = M.rng(seed), out = [], next = () => Math.floor(r() * 1e9) + 1;
    const add = (f, type, n) => out.push({ f: f.id, type, seed: next(), ...(n != null ? { n } : {}) });
    const f = fs[0], has = (x, s) => x.skills.includes(s);
    if (kind === "learn") { add(f, "match"); add(f, "memory"); add(f, f.noBuild ? "mistake" : "missing"); }
    else if (kind === "recall") { add(f, "missing"); add(f, "match"); add(f, "choose"); if (has(f, "units")) add(f, "unit"); add(f, "build"); add(f, "mistake"); if (f.kind === "rule") add(f, "problem", 0); }
    else if (kind === "apply") {
      if (has(f, "rearrange")) { if (Object.values(f.steps).some((s) => s.length > 2)) add(f, "steps"); add(f, "rearrange"); }
      add(f, "problem", 0); add(f, "problem", 1); if (f.kind === "rule") add(f, "problem", 2); else add(f, "calc");
      add(f, "compare"); add(f, "build"); if (has(f, "units")) add(f, "units");
    } else if (kind === "timed") { const types = ["missing", "choose", "unit", "missing", "choose"]; for (let i = 0; i < (limit || 24); i++) { const x = fs[i % fs.length], t = types[Math.floor(r() * types.length)]; add(x, t === "unit" && !has(x, "units") ? "choose" : t); } }
    else if (kind === "calcs") { const n = limit || 10; for (let i = 0; i < n; i++) { const x = fs[i % fs.length], turn = Math.floor(i / fs.length); add(x, turn % 2 && x.range ? "calc" : "problem", x.range ? turn >> 1 : turn); } }
    else if (kind === "practice" || kind === "exam") {
      const LEVEL = { easy: ["choose", "missing", "match", "unit"], medium: ["build", "problem", "compare", "mistake", "calc"], hard: ["problem", "rearrange", "calc", "steps", "build"] };
      const want = kind === "practice" ? ["weak", "build", "problem", "rearrange", "compare", "calc", "mistake", "unit"] : LEVEL[level] || ["build", "problem", "missing", "rearrange", "calc", "compare", "match", "problem"];
      const n = limit || 10, used = new Set(), off = Math.floor(r() * want.length);
      for (let i = 0; i < n; i++) {
        const x = fs[i % fs.length];
        // The next kind of question this formula supports and hasn't been asked yet.
        for (let k = 0; k <= want.length; k++) {
          let type = want[(off + i + k) % want.length];
          if (type === "weak") type = forSkill(x, weakest[x.id] || "recall");
          if ((type === "unit" && !has(x, "units")) || ((type === "rearrange" || type === "steps") && !has(x, "rearrange")) || (type === "calc" && !x.range) || (type === "steps" && !Object.values(x.steps || {}).some((s) => s.length > 2))) { if (k < want.length) continue; type = "build"; }
          if (used.has(`${x.id}:${type}`) && k < want.length) continue;
          used.add(`${x.id}:${type}`); add(x, type, type === "problem" ? Math.floor(i / fs.length) : undefined); break;
        }
      }
      if (kind === "exam") shuffle(out.splice(0), r).forEach((s) => out.push(s));
    }
    else if (kind === "revise") fs.forEach((x) => { add(x, "build"); add(x, forSkill(x, weakest[x.id] || (has(x, "rearrange") ? pick(["rearrange", "apply"], r) : "apply"))); });
    else if (kind === "focus") { const order = weakest[f.id] ? [weakest[f.id], ...f.skills.filter((s) => s !== weakest[f.id])] : f.skills; order.slice(0, 5).forEach((s) => add(f, forSkill(f, s))); if (order.length < 5) add(f, "problem"); }
    else { // mixed, review, mastery, placement, daily: every formula is rebuilt, then used
      const second = (x, i) => (i % 3 === 0 && has(x, "rearrange") ? "rearrange" : i % 3 === 1 ? "calc" : "compare");
      const max = limit || { mixed: 6, review: 9, mastery: 10, placement: 12, daily: 5 }[kind] || 8;
      let pool = fs.flatMap((x, i) => [{ x, t: "build", p: 0 }, { x, t: second(x, i), p: 1 }, { x, t: "problem", p: 2 }, ...(kind === "mastery" ? [] : [{ x, t: "mistake", p: 3 }]), { x, t: has(x, "units") ? "unit" : "match", p: 4 }]);
      // Placement needs one question on every formula it lets the student skip.
      pool = pool.map((o) => ({ ...o, k: o.p + r() * 0.5 })).sort((a, b) => a.k - b.k).slice(0, Math.max(max, kind === "placement" ? Math.min(fs.length, 14) : 0));
      shuffle(pool, r).forEach((o) => add(o.x, o.t));
    }
    return out;
  }
  const forSkill = (f, s) => ({ recall: "build", variables: f.vars.length > 1 ? "match" : "meaning", units: "units", rearrange: "rearrange", apply: "problem" })[s] || "build";
  /* A similar question to try after a mistake. */
  const similar = (spec, f, seed) => ({ f: spec.f, seed, type: ({ choose: "missing", missing: "choose", build: "missing", memory: "missing", steps: "rearrange", mistake: "choose", problem: f.range || f.kind === "rule" ? "calc" : "problem", unit: "units", units: "unit", compare: "problem" })[spec.type] || spec.type, ...(spec.type === "problem" ? { n: (spec.n ?? 0) + 1 } : {}) });
  return { build, grade, plan, similar, tex, lhsTex, value, env, num, join, cap };
});
