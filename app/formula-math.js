/* ==========================================================================
   Formula maths: a small, dependency-free expression engine for Formula Quest.

     parse("m*a", syms)          text -> tree (known symbols, numbers, + - * / ^, functions)
     evaluate(tree, env)         numeric value
     toTex(tree, texOf)          KaTeX source, with proper fractions, roots and powers
     equivalent(a, b, syms)      true when two expressions are the same maths, however written
     dimsOf(tree, unitOf)        dimensional analysis (throws when units can't be added)
     parseUnit / parseQuantity   "15 N", "1.5 x 10^3 kPa", "3/4", "72 km/h"
     gradeNumber(...)            numeric marking with tolerance and unit conversion
     derivative(tree, x, env)    numeric derivative, used to verify content

   Answers are compared by value at many sample points, never by spelling, so
   F/m, F ÷ m and m⁻¹F are all accepted. Used by the app, the content build
   (tools/library/formulas.mjs) and the tests.
   ========================================================================== */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.RecalroFormulaMath = api;
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  /* sin 180° and cos 90° come out as about 1e-16: treat that as the zero it is, so really tiny physical values can be shown. */
  const snap = (v) => (Math.abs(v) < 1e-15 ? 0 : v);
  const FN = { sin: (x) => snap(Math.sin(x)), cos: (x) => snap(Math.cos(x)), tan: (x) => snap(Math.tan(x)), sec: (x) => 1 / Math.cos(x), asin: Math.asin, acos: Math.acos, atan: Math.atan, log: Math.log10, ln: Math.log, exp: Math.exp, sqrt: Math.sqrt };
  const TIDY = [[/[×·∙]/g, "*"], [/÷/g, "/"], [/[−–]/g, "-"], [/²/g, "^2"], [/³/g, "^3"], [/½/g, "(1/2)"], [/√/g, "sqrt"], [/π/g, "pi"]];
  const tidy = (s) => TIDY.reduce((t, [a, b]) => t.replace(a, b), String(s));

  function tokens(src, syms) {
    const s = tidy(src), known = [...syms, ...Object.keys(FN), "pi"].sort((a, b) => b.length - a.length), out = [];
    for (let i = 0; i < s.length;) {
      if (/\s/.test(s[i])) { i++; continue; }
      const n = s.slice(i).match(/^(\d+\.?\d*|\.\d+)/);
      if (n) { out.push({ n: Number(n[0]) }); i += n[0].length; continue; }
      if ("+-*/^()".includes(s[i])) { out.push({ op: s[i++] }); continue; }
      const id = known.find((k) => s.startsWith(k, i));
      if (!id) throw new Error(`Unknown symbol "${s[i]}"`);
      out.push({ id }); i += id.length;
    }
    return out;
  }
  /* Nodes: {n} {v} {op,a,b} {neg} {fn,a} */
  function parse(src, syms = []) {
    const t = tokens(src, syms);
    let p = 0;
    const at = (op) => t[p]?.op === op, eat = (op) => (at(op) ? (p++, true) : false);
    const expr = () => { let a = term(); for (;;) { if (eat("+")) a = { op: "+", a, b: term() }; else if (eat("-")) a = { op: "-", a, b: term() }; else return a; } };
    const startsAtom = () => t[p] && (t[p].n != null || t[p].id || t[p].op === "(");
    const term = () => { let a = unary(); for (;;) { if (eat("*")) a = { op: "*", a, b: unary() }; else if (eat("/")) a = { op: "/", a, b: unary() }; else if (startsAtom()) a = { op: "*", a, b: power() }; else return a; } };
    const unary = () => (eat("-") ? { neg: unary() } : eat("+") ? unary() : power());
    const power = () => { const b = atom(); return eat("^") ? { op: "^", a: b, b: unary() } : b; };
    const atom = () => {
      const k = t[p++];
      if (!k) throw new Error("The expression isn't finished");
      if (k.n != null) return { n: k.n };
      if (k.op === "(") { const a = expr(); if (!eat(")")) throw new Error("A bracket isn't closed"); return a; }
      if (k.id === "pi") return { v: "pi" };
      if (FN[k.id] && !syms.includes(k.id)) {
        // sin^2(x) means (sin x)^2
        let pow = null; if (eat("^")) pow = atom();
        let a; if (eat("(")) { a = expr(); if (!eat(")")) throw new Error("A bracket isn't closed"); } else a = atom();
        const f = { fn: k.id, a }; return pow ? { op: "^", a: f, b: pow } : f;
      }
      if (k.id) return { v: k.id };
      throw new Error(`"${k.op}" needs something before it`);
    };
    if (!t.length) throw new Error("Nothing entered yet");
    const out = expr();
    if (p < t.length) throw new Error(`"${t[p].op || t[p].id || t[p].n}" is out of place`);
    return out;
  }
  function evaluate(e, env = {}) {
    if (e.n != null) return e.n;
    if (e.v) return e.v === "pi" && !("pi" in env) ? Math.PI : e.v in env ? env[e.v] : NaN;
    if (e.neg) return -evaluate(e.neg, env);
    if (e.fn) return FN[e.fn](evaluate(e.a, env));
    const a = evaluate(e.a, env), b = evaluate(e.b, env);
    if (e.op === "+" || e.op === "-") { const r = e.op === "+" ? a + b : a - b; return Math.abs(r) < 1e-14 * Math.max(Math.abs(a), Math.abs(b)) ? 0 : r; } // 0.3 − 0.2 − 0.1 is zero
    return e.op === "*" ? a * b : e.op === "/" ? a / b : Math.pow(a, b);
  }
  const varsIn = (e, out = new Set()) => { if (e.v && e.v !== "pi") out.add(e.v); [e.a, e.b, e.neg].forEach((x) => x && varsIn(x, out)); return out; };

  /* ---------- TeX ---------- */
  const lead = (e) => (e.op === "*" ? lead(e.a) : !!e.neg); // a product that starts with a minus sign
  const prec = (e) => (e.op === "*" && lead(e) ? 1.5 : e.op === "+" || e.op === "-" ? 1 : e.neg ? 1.5 : e.op === "*" ? 2 : e.op === "/" ? 4 : e.op === "^" ? 3 : 4);
  function toTex(e, texOf = (v) => v) {
    const tex = (x) => toTex(x, texOf), wrap = (x, min) => (prec(x) < min ? `\\left(${tex(x)}\\right)` : tex(x));
    if (e.n != null) return String(e.n);
    if (e.v) return e.v === "pi" ? "\\pi" : texOf(e.v);
    if (e.neg) return `-${wrap(e.neg, 2)}`;
    if (e.fn === "sqrt") return `\\sqrt{${tex(e.a)}}`;
    if (e.fn === "exp") return `e^{${tex(e.a)}}`;
    if (e.fn) return `\\${{ acos: "cos^{-1}", asin: "sin^{-1}", atan: "tan^{-1}" }[e.fn] || e.fn}${e.a.v || e.a.n != null ? ` ${tex(e.a)}` : `\\left(${tex(e.a)}\\right)`}`;
    if (e.op === "/") return `\\frac{${tex(e.a)}}{${tex(e.b)}}`;
    if (e.op === "^") {
      if (e.a.fn && e.a.fn !== "sqrt" && e.a.fn !== "exp") return `\\${e.a.fn}^{${tex(e.b)}}${e.a.a.v ? ` ${tex(e.a.a)}` : `\\left(${tex(e.a.a)}\\right)`}`;
      return `${e.a.op === "/" || /\\frac/.test(tex(e.a)) ? `\\left(${tex(e.a)}\\right)` : wrap(e.a, 4)}^{${tex(e.b)}}`;
    }
    if (e.op === "*" && lead(e)) { const pos = (x) => (x.neg ? x.neg : { ...x, a: pos(x.a) }); return `-${wrap(pos(e), 2)}`; }
    if (e.op === "*") {
      const a = wrap(e.a, 2), b = wrap(e.b, 2), num = (x) => (x.n != null ? true : x.op === "*" || x.op === "^" ? num(x.a) : x.op === "/" ? true : false);
      const tight = !num(e.b) && !/^(\\left\()?\\frac/.test(b);
      return tight ? `${a}${/[a-zA-Z]$/.test(a) && /\\[a-zA-Z]+$/.test(a) ? " " : ""}${e.b.fn ? "\\," : ""}${b}` : `${a} \\times ${b}`.replace(/\\times (\\frac\{d)/, "\\cdot $1");
    }
    return `${tex(e.a)} ${e.op} ${wrap(e.b, e.op === "-" ? 1.6 : 1)}`;
  }

  /* ---------- Equivalence ---------- */
  function rng(seed) { let s = seed >>> 0 || 1; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  const close = (a, b, rel = 1e-8) => Math.abs(a - b) <= rel * Math.max(1, Math.abs(a), Math.abs(b));
  /* Physical quantities are sampled as positive values; functions of x also at negative ones. */
  function equivalent(a, b, { signed = [] } = {}) {
    const names = [...new Set([...varsIn(a), ...varsIn(b)])], r = rng(20261230);
    let good = 0;
    for (let i = 0; i < 60 && good < 14; i++) {
      const env = {};
      names.forEach((v) => { env[v] = 0.35 + r() * 2.4; if (signed.includes(v) && r() < 0.4) env[v] *= -1; });
      const x = evaluate(a, env), y = evaluate(b, env);
      if (!Number.isFinite(x) && !Number.isFinite(y)) continue;
      if (!Number.isFinite(x) || !Number.isFinite(y) || !close(x, y)) return false;
      good++;
    }
    return good >= 6;
  }
  function derivative(e, x, env) { const h = 1e-5, f = (d) => evaluate(e, { ...env, [x]: env[x] + d }); return (f(-2 * h) - 8 * f(-h) + 8 * f(h) - f(2 * h)) / (12 * h); }
  /* True when df is the derivative of f with respect to x. */
  function isDerivative(f, df, x = "x") {
    const names = [...new Set([...varsIn(f), ...varsIn(df), x])], r = rng(7);
    let good = 0;
    for (let i = 0; i < 40 && good < 10; i++) {
      const env = Object.fromEntries(names.map((v) => [v, 0.5 + r() * 1.6]));
      const a = derivative(f, x, env), b = evaluate(df, env);
      if (!Number.isFinite(a) || !Number.isFinite(b)) continue;
      if (Math.abs(a - b) > 1e-4 * Math.max(1, Math.abs(b))) return false;
      good++;
    }
    return good >= 6;
  }

  /* ---------- Units: [mass, length, time, temperature, amount, current] ---------- */
  const U = (() => {
    const K = { M: 0, L: 1, T: 2, K: 3, N: 4, I: 5 }, u = {};
    const add = (name, f, dims = {}) => { const d = [0, 0, 0, 0, 0, 0]; for (const k in dims) d[K[k]] = dims[k]; u[name] = [f, ...d]; };
    add("", 1); add("rad", 1); add("°", 1); add("%", 0.01);
    add("kg", 1, { M: 1 }); add("g", 1e-3, { M: 1 }); add("t", 1e3, { M: 1 }); add("tonne", 1e3, { M: 1 });
    add("m", 1, { L: 1 }); add("L", 1e-3, { L: 3 });
    add("s", 1, { T: 1 }); add("min", 60, { T: 1 }); add("h", 3600, { T: 1 }); add("hr", 3600, { T: 1 }); add("Hz", 1, { T: -1 });
    add("K", 1, { K: 1 }); add("°C", 1, { K: 1 }); add("mol", 1, { N: 1 }); add("A", 1, { I: 1 });
    add("N", 1, { M: 1, L: 1, T: -2 }); add("J", 1, { M: 1, L: 2, T: -2 }); add("kWh", 3.6e6, { M: 1, L: 2, T: -2 }); add("W", 1, { M: 1, L: 2, T: -3 });
    add("Pa", 1, { M: 1, L: -1, T: -2 }); add("bar", 1e5, { M: 1, L: -1, T: -2 }); add("atm", 101325, { M: 1, L: -1, T: -2 });
    add("C", 1, { I: 1, T: 1 }); add("V", 1, { M: 1, L: 2, T: -3, I: -1 }); add("Ω", 1, { M: 1, L: 2, T: -3, I: -2 }); add("F", 1, { M: -1, L: -2, T: 4, I: 2 });
    add("T", 1, { M: 1, T: -2, I: -1 }); add("Wb", 1, { M: 1, L: 2, T: -2, I: -1 }); add("H", 1, { M: 1, L: 2, T: -2, I: -2 });
    return u;
  })();
  const PRE = { k: 1e3, M: 1e6, G: 1e9, c: 1e-2, m: 1e-3, d: 1e-1, "μ": 1e-6, "µ": 1e-6 };
  function unitAtom(s) {
    if (U[s]) return U[s];
    const p = PRE[s[0]], base = U[s.slice(1)];
    return p && base && s.length > 1 && !["", "kg", "min", "h", "hr", "t", "tonne", "atm", "kWh", "°", "°C", "%", "rad"].includes(s.slice(1)) ? [p * base[0], ...base.slice(1)] : null;
  }
  /* "kg m/s^2", "N·s", "kg/(m·s)", "m s⁻¹" -> { f: factor to SI, d: [M,L,T] } or null */
  function parseUnit(text) {
    const SUP = { "⁰": 0, "¹": 1, "²": 2, "³": 3, "⁴": 4, "⁻": "-" };
    const s = String(text ?? "").trim().replace(/[⁰¹²³⁴⁻]+/g, (m) => `^${[...m].map((c) => SUP[c]).join("")}`).replace(/[·∙*×]/g, " ").replace(/\s+/g, " ");
    if (!s) return { f: 1, d: [0, 0, 0, 0, 0, 0] };
    let f = 1, sign = 1; const d = [0, 0, 0, 0, 0, 0], stack = [];
    let after = 1;
    for (const tk of s.match(/\(|\)|\/|[^\s()/]+/g) || []) {
      if (tk === "/") { after = -1; continue; }
      if (tk === "(") { stack.push(sign); sign *= after; after = 1; continue; }
      if (tk === ")") { if (!stack.length) return null; sign = stack.pop(); after = 1; continue; }
      const m = tk.match(/^([^\d^-]+)(?:\^?(-?\d+))?$/), a = m && unitAtom(m[1]);
      if (!a) return null;
      const k = (m[2] ? Number(m[2]) : 1) * sign * after; after = 1;
      f *= a[0] ** k; for (let i = 0; i < 6; i++) d[i] += a[i + 1] * k;
    }
    return stack.length ? null : { f, d };
  }
  const sameDims = (a, b) => a.d.every((x, i) => Math.abs(x - b.d[i]) < 1e-9);
  /* Dimensions of an expression; dimOf(symbol) gives the six powers above. */
  function dimsOf(e, dimOf) {
    const zero = [0, 0, 0, 0, 0, 0], eq = (a, b) => a.every((x, i) => Math.abs(x - b[i]) < 1e-9);
    if (e.n != null) return zero;
    if (e.v) return e.v === "pi" ? zero : dimOf(e.v);
    if (e.neg) return dimsOf(e.neg, dimOf);
    if (e.fn === "sqrt") return dimsOf(e.a, dimOf).map((x) => x / 2);
    if (e.fn) { if (!eq(dimsOf(e.a, dimOf), zero)) throw new Error(`${e.fn} of a quantity with units`); return zero; }
    const a = dimsOf(e.a, dimOf);
    if (e.op === "^" && eq(a, zero)) { if (!eq(dimsOf(e.b, dimOf), zero)) throw new Error("exponent has units"); return zero; }
    if (e.op === "^") { if (e.b.op === "/" && e.b.a.n != null && e.b.b.n != null) return a.map((x) => x * evaluate(e.b)); if (e.b.n == null && !(e.b.neg?.n != null)) throw new Error("exponent must be a number"); const k = evaluate(e.b); return a.map((x) => x * k); }
    const b = dimsOf(e.b, dimOf);
    if (e.op === "*") return a.map((x, i) => x + b[i]);
    if (e.op === "/") return a.map((x, i) => x - b[i]);
    if (!eq(a, b)) throw new Error("adds quantities with different units");
    return a;
  }

  /* ---------- Numbers typed by students ---------- */
  function parseQuantity(text) {
    let s = tidy(String(text ?? "")).replace(/\s+/g, " ").trim();
    s = s.replace(/(\d),(?=\d{3}(\D|$))/g, "$1");
    const m = s.match(/^([-+]?(?:\d+\.?\d*|\.\d+))(?:\s*(?:e|[x*]\s*10\s*\^?\s*\(?)\s*([-+]?\d+)\)?)?(?:\s*\/\s*(\d+\.?\d*)(?![\d.]*\s*\^))?\s*(.*)$/i);
    if (!m) return null;
    let value = Number(m[1]);
    if (m[2] != null) value *= 10 ** Number(m[2]);
    if (m[3] != null) { if (!Number(m[3])) return null; value /= Number(m[3]); }
    return Number.isFinite(value) ? { value, unit: m[4].trim() } : null;
  }
  /* Result: { ok, reason: "" | "number" | "unit" | "size" | "sign" }. A unit is optional; if typed it must fit, and is converted. */
  function gradeNumber(text, answer, unit = "", { rel = 0.01, abs = 0, diff = false } = {}) {
    const q = parseQuantity(text);
    if (!q) return { ok: false, reason: "number" };
    let v = q.value;
    if (q.unit) {
      const a = parseUnit(q.unit), b = parseUnit(unit);
      if (!a || !b || !sameDims(a, b) || (unit === "°") !== (q.unit === "°") || (/°C/.test(q.unit) && !/°C/.test(unit) && !diff)) return { ok: false, reason: "unit" };
      v = (v * a.f) / b.f;
    }
    const tol = Math.max(Math.abs(answer) * rel, abs, answer === 0 ? 1e-12 : 0);
    if (Math.abs(v - answer) <= tol * (1 + 1e-9)) return { ok: true, reason: "", value: v };
    if (answer !== 0 && Math.abs(v + answer) <= tol) return { ok: false, reason: "sign", value: v };
    const k = answer !== 0 && v !== 0 ? Math.log10(Math.abs(v / answer)) : NaN;
    return { ok: false, reason: Math.abs(k) > 0.9 && Math.abs(k - Math.round(k)) < 0.006 ? "size" : "value", value: v };
  }
  /* Display: three significant figures, scientific notation for very large or small values. */
  function show(v, sf = 3) {
    if (!Number.isFinite(v)) return "—";
    if (v === 0 || Math.abs(v) < 1e-60) return "0";
    const a = Math.abs(v), r = Number(v.toPrecision(sf));
    if (a >= 1e6 || a < 1e-3) { const [m, e] = r.toExponential().split("e"); return `${Number(m)} × 10^${Number(e)}`; }
    return a >= 1000 ? String(Math.round(Number(v.toPrecision(Math.max(sf, 4))))) : String(r);
  }
  return { parse, evaluate, varsIn, toTex, equivalent, derivative, isDerivative, parseUnit, sameDims, dimsOf, parseQuantity, gradeNumber, show, rng, tidy };
});
