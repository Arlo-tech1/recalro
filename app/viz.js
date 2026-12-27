/* ==========================================================================
   Recalro visual teaching components. Loaded on demand by the lesson player
   only when a lesson contains a "visual" block, so it never weighs on the
   first page load. Plain SVG + DOM; no dependencies.

   A lesson declares a block:
     { "type": "visual", "widget": "<name>", "title", "intro", "params": {...},
       "assumptions": [...], "alt": "text description", "tasks": [{ "prompt", "when", "observe" }] }

   R.viz.mount(el, block, { onState, onActivity }) renders the widget into el.
     onState(state)      called whenever the student changes something; the
                         player uses it to tick off guided tasks ("when").
     onActivity(result)  called when an activity is completed (e.g. ordering).
   Widgets: graph · force-cart · gear-train · projectile · sequence ·
            derivation · formula · timeline

   Accuracy: every number shown is computed from the model stated in the
   block's assumptions. Animations are paused and replaced by a still frame
   when the student prefers reduced motion; the controls and readouts work
   the same either way.
   ========================================================================== */
(function () {
  "use strict";
  const R = window.R, esc = R.esc, icon = R.icon;
  const NS = "http://www.w3.org/2000/svg";
  const reduced = () => (R.reducedMotion ? R.reducedMotion() : window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  const fmt = (v, d = 2) => (Number.isFinite(v) ? (Math.abs(v) >= 1000 ? v.toFixed(0) : Number(v.toFixed(d)).toString()) : "—");
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };

  /* ---------- Safe expression parser: numbers, x and named parameters, + - * / ^, functions ---------- */
  const FUNCS = { sin: Math.sin, cos: Math.cos, tan: Math.tan, exp: Math.exp, ln: Math.log, log: Math.log10, sqrt: Math.sqrt, abs: Math.abs };
  function compile(src) {
    const s = String(src).replace(/\s+/g, ""), toks = [];
    for (let i = 0; i < s.length;) {
      const m = s.slice(i).match(/^(\d+\.?\d*|\.\d+)|^([a-zA-Z_][a-zA-Z0-9_]*)|^([-+*/^(),])/);
      if (!m) throw new Error(`Unexpected "${s[i]}" in ${src}`);
      toks.push(m[1] ? { n: Number(m[1]) } : m[2] ? { id: m[2] } : { op: m[3] }); i += m[0].length;
    }
    let p = 0;
    const peek = () => toks[p], eat = (op) => { if (toks[p]?.op === op) { p++; return true; } return false; };
    const expr = () => { let a = term(); for (;;) { if (eat("+")) { const l = a, r = term(); a = (v) => l(v) + r(v); } else if (eat("-")) { const l = a, r = term(); a = (v) => l(v) - r(v); } else return a; } };
    const term = () => { let a = unary(); for (;;) { if (eat("*")) { const l = a, r = unary(); a = (v) => l(v) * r(v); } else if (eat("/")) { const l = a, r = unary(); a = (v) => l(v) / r(v); } else if (peek() && (peek().n != null || peek().id || peek().op === "(")) { const l = a, r = unary(); a = (v) => l(v) * r(v); } else return a; } };
    const unary = () => { if (eat("-")) { const a = unary(); return (v) => -a(v); } if (eat("+")) return unary(); return power(); };
    const power = () => { const b = atom(); if (eat("^")) { const e = unary(); return (v) => Math.pow(b(v), e(v)); } return b; };
    const atom = () => {
      const t = toks[p++];
      if (!t) throw new Error(`Incomplete expression ${src}`);
      if (t.n != null) return () => t.n;
      if (t.op === "(") { const a = expr(); if (!eat(")")) throw new Error(`Missing ) in ${src}`); return a; }
      if (t.id) {
        if (FUNCS[t.id]) { if (!eat("(")) throw new Error(`${t.id} needs ( )`); const a = expr(); if (!eat(")")) throw new Error(`Missing ) in ${src}`); const f = FUNCS[t.id]; return (v) => f(a(v)); }
        if (t.id === "pi") return () => Math.PI;
        if (t.id === "e") return () => Math.E;
        const k = t.id; return (v) => (k in v ? v[k] : NaN);
      }
      throw new Error(`Unexpected ${t.op} in ${src}`);
    };
    const f = expr();
    if (p !== toks.length) throw new Error(`Unexpected input in ${src}`);
    return f;
  }

  /* ---------- Shared bits ---------- */
  const svgEl = (tag, attrs = {}, parent) => { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); if (parent) parent.append(e); return e; };
  function slider(c) {
    const id = `vz-${R.uid()}`;
    return `<label class="vz-ctl" for="${id}"><span class="vz-ctl-top"><b>${esc(c.label)}</b><output data-out="${c.key}">${fmt(c.value, c.dp ?? 2)}${c.unit ? ` ${esc(c.unit)}` : ""}</output></span>
      <input id="${id}" type="range" data-key="${c.key}" min="${c.min}" max="${c.max}" step="${c.step}" value="${c.value}" aria-valuetext="${fmt(c.value, c.dp ?? 2)}${c.unit ? ` ${esc(c.unit)}` : ""}"></label>`;
  }
  function wireSliders(root, specs, state, onChange) {
    root.addEventListener("input", (e) => {
      const inp = e.target.closest("input[type=range][data-key]"); if (!inp) return;
      const spec = specs.find((s) => s.key === inp.dataset.key); if (!spec) return;
      state[spec.key] = Number(inp.value);
      const txt = `${fmt(state[spec.key], spec.dp ?? 2)}${spec.unit ? ` ${spec.unit}` : ""}`;
      const out = root.querySelector(`[data-out="${spec.key}"]`); if (out) out.textContent = txt;
      inp.setAttribute("aria-valuetext", txt);
      onChange(spec.key);
    });
  }
  const shell = (cls, stage, controls, readout) => `<div class="vz ${cls}"><div class="vz-stage">${stage}</div><div class="vz-side"><div class="vz-controls">${controls}</div><div class="vz-readout" aria-live="polite" aria-atomic="true">${readout}</div></div></div>`;
  const spec = (key, label, def, fallback) => { const d = def || fallback; return { key, label, min: d[0], max: d[1], step: d[2], value: d[3], unit: d[4] ?? fallback[4], dp: d[5] ?? fallback[5] }; };

  /* ======================= graph ======================= */
  /* params: { fn | functions:[{label, fn}], domain:[a,b], range:[c,d], x0, mode:"tangent"|"secant"|"area"|"riemann"|"plot",
               sliders:[{key,label,min,max,step,value}], from, to, n } */
  function graph(el, b, ctx) {
    const P = b.params || {};
    const fns = (P.functions || [{ label: P.label || `f(x) = ${P.fn}`, fn: P.fn }]).map((f) => ({ ...f, f: compile(f.fn) }));
    const [x1, x2] = P.domain || [-4, 4];
    const mode = P.mode || "tangent";
    const extra = (P.sliders || []).map((s) => ({ ...s, dp: s.dp ?? 2 }));
    const specs = [
      ...(mode === "tangent" || mode === "secant" ? [{ key: "x0", label: "Point x₀", min: x1, max: x2, step: P.step ?? 0.05, value: P.x0 ?? 1, dp: 2 }] : []),
      ...(mode === "secant" ? [{ key: "h", label: "Gap h", min: 0.01, max: P.hMax ?? 2, step: 0.01, value: P.h ?? 1.5, dp: 2 }] : []),
      ...(mode === "area" || mode === "riemann" ? [{ key: "from", label: "From a", min: x1, max: x2, step: P.step ?? 0.05, value: P.from ?? 0, dp: 2 }, { key: "to", label: "To b", min: x1, max: x2, step: P.step ?? 0.05, value: P.to ?? 2, dp: 2 }] : []),
      ...(mode === "riemann" ? [{ key: "n", label: "Rectangles n", min: 1, max: 60, step: 1, value: P.n ?? 4, dp: 0 }] : []),
      ...extra,
    ];
    const state = { fi: 0 }; specs.forEach((s) => (state[s.key] = s.value));
    const W = 360, H = 260, pad = 28;
    const scope = (x) => ({ ...state, x });
    const fnAt = (x) => fns[state.fi].f(scope(x));
    const deriv = (x) => { const h = 1e-4 * Math.max(1, Math.abs(x)); return (fnAt(x + h) - fnAt(x - h)) / (2 * h); };
    const integral = (a, c) => { const n = 600, h = (c - a) / n; let s = fnAt(a) + fnAt(c); for (let i = 1; i < n; i++) s += fnAt(a + i * h) * (i % 2 ? 4 : 2); return (s * h) / 3; };
    el.innerHTML = shell("vz-graph",
      `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(b.title || "Graph")}" class="vz-svg"></svg>`,
      `${fns.length > 1 ? `<div class="vz-fns" role="radiogroup" aria-label="Function">${fns.map((f, i) => `<button type="button" class="vz-chip ${i === 0 ? "is-on" : ""}" role="radio" aria-checked="${i === 0}" data-fi="${i}">${esc(f.label)}</button>`).join("")}</div>` : `<p class="vz-fnlabel">${esc(fns[0].label)}</p>`}${specs.map(slider).join("")}`, "");
    const svg = el.querySelector("svg"), readout = el.querySelector(".vz-readout");
    function yRange() {
      if (P.range) return P.range;
      let lo = Infinity, hi = -Infinity;
      for (let i = 0; i <= 120; i++) { const y = fnAt(x1 + ((x2 - x1) * i) / 120); if (Number.isFinite(y)) { lo = Math.min(lo, y); hi = Math.max(hi, y); } }
      if (!Number.isFinite(lo)) return [-1, 1];
      const padY = (hi - lo || 2) * 0.15; return [Math.min(lo - padY, 0), Math.max(hi + padY, 0)];
    }
    function draw() {
      const [y1, y2] = yRange();
      const X = (x) => pad + ((x - x1) / (x2 - x1)) * (W - 2 * pad), Y = (y) => H - pad - ((y - y1) / (y2 - y1)) * (H - 2 * pad);
      svg.textContent = "";
      const g = svgEl("g", {}, svg);
      // grid + axes
      const step = (span) => { const raw = span / 8, p10 = Math.pow(10, Math.floor(Math.log10(raw))); return [1, 2, 5, 10].map((m) => m * p10).find((s) => s >= raw); };
      const sx = step(x2 - x1), sy = step(y2 - y1);
      for (let x = Math.ceil(x1 / sx) * sx; x <= x2 + 1e-9; x += sx) { svgEl("line", { x1: X(x), x2: X(x), y1: pad, y2: H - pad, class: "vz-grid" }, g); if (Math.abs(x) > 1e-9) svgEl("text", { x: X(x), y: clamp(Y(0) + 13, pad + 10, H - 6), class: "vz-tick", "text-anchor": "middle" }, g).textContent = fmt(x, 2); }
      for (let y = Math.ceil(y1 / sy) * sy; y <= y2 + 1e-9; y += sy) { svgEl("line", { x1: pad, x2: W - pad, y1: Y(y), y2: Y(y), class: "vz-grid" }, g); if (Math.abs(y) > 1e-9) svgEl("text", { x: clamp(X(0) - 4, pad + 14, W - 4), y: Y(y) + 3, class: "vz-tick", "text-anchor": "end" }, g).textContent = fmt(y, 2); }
      if (y1 <= 0 && y2 >= 0) svgEl("line", { x1: pad, x2: W - pad, y1: Y(0), y2: Y(0), class: "vz-axis" }, g);
      if (x1 <= 0 && x2 >= 0) svgEl("line", { x1: X(0), x2: X(0), y1: pad, y2: H - pad, class: "vz-axis" }, g);
      const clip = svgEl("clipPath", { id: `vzc-${el.dataset.vzid}` }, g); svgEl("rect", { x: pad, y: pad, width: W - 2 * pad, height: H - 2 * pad }, clip);
      const plot = svgEl("g", { "clip-path": `url(#vzc-${el.dataset.vzid})` }, g);
      let lines = [];
      if (mode === "area" || mode === "riemann") {
        const a = Math.min(state.from, state.to), c = Math.max(state.from, state.to);
        if (mode === "riemann") {
          const n = Math.round(state.n), w = (c - a) / n;
          for (let i = 0; i < n; i++) { const xm = a + (i + 0.5) * w, y = fnAt(xm); svgEl("rect", { x: X(a + i * w), width: Math.max(0.5, X(a + (i + 1) * w) - X(a + i * w)), y: Math.min(Y(y), Y(0)), height: Math.abs(Y(y) - Y(0)), class: y >= 0 ? "vz-rect" : "vz-rect is-neg" }, plot); }
        } else {
          let d = `M${X(a)},${Y(0)}`; for (let i = 0; i <= 80; i++) { const x = a + ((c - a) * i) / 80; d += `L${X(x)},${Y(fnAt(x))}`; } d += `L${X(c)},${Y(0)}Z`;
          svgEl("path", { d, class: "vz-area" }, plot);
        }
      }
      let d = "", pen = false;
      for (let i = 0; i <= 240; i++) { const x = x1 + ((x2 - x1) * i) / 240, y = fnAt(x); if (!Number.isFinite(y) || Math.abs(y) > 1e6) { pen = false; continue; } d += `${pen ? "L" : "M"}${X(x).toFixed(1)},${Y(y).toFixed(1)}`; pen = true; }
      svgEl("path", { d, class: "vz-curve" }, plot);
      if (mode === "tangent" || mode === "secant") {
        const x0 = state.x0, y0 = fnAt(x0), m = deriv(x0);
        svgEl("line", { x1: X(x1), y1: Y(y0 + m * (x1 - x0)), x2: X(x2), y2: Y(y0 + m * (x2 - x0)), class: "vz-tangent" }, plot);
        if (mode === "secant") {
          const xh = x0 + state.h, yh = fnAt(xh), ms = (yh - y0) / state.h;
          svgEl("line", { x1: X(x1), y1: Y(y0 + ms * (x1 - x0)), x2: X(x2), y2: Y(y0 + ms * (x2 - x0)), class: "vz-secant" }, plot);
          svgEl("circle", { cx: X(xh), cy: Y(yh), r: 5, class: "vz-pt is-2" }, plot);
          lines = [`f(x₀) = ${fmt(y0, 3)}`, `f(x₀ + h) = ${fmt(yh, 3)}`, `Secant slope = [f(x₀+h) − f(x₀)] / h = <b>${fmt(ms, 3)}</b>`, `Tangent slope f′(x₀) = <b>${fmt(m, 3)}</b>`, `Difference: ${fmt(Math.abs(ms - m), 3)}${state.h <= 0.05 ? " (h is tiny, so the secant is almost the tangent)" : ""}`];
          Object.assign(state, { slope: m, secantSlope: ms, y0 });
        } else {
          lines = [`At x₀ = ${fmt(x0, 2)}: f(x₀) = ${fmt(y0, 3)}`, `Slope of the tangent f′(x₀) = <b>${fmt(m, 3)}</b>`, `Tangent line: y = ${fmt(m, 3)}(x − ${fmt(x0, 2)}) + ${fmt(y0, 3)}`, m > 1e-6 ? "The curve is rising here." : m < -1e-6 ? "The curve is falling here." : "The tangent is flat: a turning point (or a flat point)."];
          Object.assign(state, { slope: m, y0 });
        }
        svgEl("circle", { cx: X(x0), cy: Y(y0), r: 5.5, class: "vz-pt" }, plot);
      }
      if (mode === "area" || mode === "riemann") {
        const a = state.from, c = state.to, exact = integral(a, c);
        Object.assign(state, { area: exact });
        lines = [`∫ from ${fmt(a, 2)} to ${fmt(c, 2)} of f(x) dx = <b>${fmt(exact, 4)}</b>`];
        if (mode === "riemann") { const n = Math.round(state.n), w = (c - a) / n; let s = 0; for (let i = 0; i < n; i++) s += fnAt(a + (i + 0.5) * w) * w; state.riemann = s; lines.push(`Midpoint sum with ${n} rectangle${n === 1 ? "" : "s"} = <b>${fmt(s, 4)}</b>`, `Error: ${fmt(Math.abs(s - exact), 4)}. More rectangles → closer to the exact area.`); }
        lines.push("Area below the x-axis counts as negative.");
      }
      if (mode === "plot") { lines = (P.readouts || []).map((r) => `${esc(r.label)} = <b>${fmt(compile(r.expr)(scope(0)), r.dp ?? 3)}</b>`); }
      readout.innerHTML = `<ul>${lines.map((l) => `<li>${l}</li>`).join("")}</ul>`;
      ctx.onState({ ...state, fn: fns[state.fi].fn });
    }
    wireSliders(el, specs, state, () => draw()); // synchronous: cheap, and every value the student passes through counts for tasks
    el.addEventListener("click", (e) => { const c = e.target.closest("[data-fi]"); if (!c) return; state.fi = Number(c.dataset.fi); el.querySelectorAll("[data-fi]").forEach((x) => { x.classList.toggle("is-on", x === c); x.setAttribute("aria-checked", String(x === c)); }); draw(); });
    draw();
    return {};
  }

  /* ======================= force-cart (Newton's second law) ======================= */
  /* params: { force:[min,max,step,value], mass:[...], friction:[...]|null, g: 9.8, track: 10 } */
  function forceCart(el, b, ctx) {
    const P = b.params || {}, g = P.g ?? 9.8, L = P.track ?? 10;
    const specs = [spec("F", "Applied force F", P.force, [0, 60, 1, 20, "N", 0]), spec("m", "Mass m", P.mass, [1, 20, 0.5, 5, "kg", 1]), ...(P.friction ? [spec("mu", "Friction coefficient μ", P.friction, [0, 0.6, 0.05, 0, "", 2])] : [])];
    const state = {}; specs.forEach((s) => (state[s.key] = s.value)); if (state.mu == null) state.mu = 0;
    const W = 360, H = 200;
    el.innerHTML = shell("vz-cart", `<svg viewBox="0 0 ${W} ${H}" class="vz-svg" role="img" aria-label="A cart pushed along a level track">
        <line x1="14" y1="150" x2="${W - 14}" y2="150" class="vz-track"/>
        ${Array.from({ length: 11 }, (_, i) => `<line x1="${20 + i * ((W - 40) / 10)}" y1="150" x2="${20 + i * ((W - 40) / 10)}" y2="156" class="vz-tickline"/><text x="${20 + i * ((W - 40) / 10)}" y="168" class="vz-tick" text-anchor="middle">${i}</text>`).join("")}
        <text x="${W - 16}" y="182" class="vz-tick" text-anchor="end">distance (m)</text>
        <g data-cart><rect x="-26" y="112" width="52" height="30" rx="6" class="vz-body"/><circle cx="-14" cy="145" r="6" class="vz-wheel"/><circle cx="14" cy="145" r="6" class="vz-wheel"/><text data-mlabel x="0" y="132" text-anchor="middle" class="vz-blabel"></text>
          <g data-farrow><line x1="26" y1="122" x2="26" y2="122" class="vz-force"/><path d="" class="vz-force-head"/></g>
          <g data-frarrow><line x1="-26" y1="138" x2="-26" y2="138" class="vz-friction"/><path d="" class="vz-friction-head"/></g></g>
        <text data-tlabel x="18" y="28" class="vz-big"></text></svg>
        <svg viewBox="0 0 ${W} 110" class="vz-svg vz-vt" role="img" aria-label="Velocity–time graph"><line x1="34" y1="92" x2="${W - 10}" y2="92" class="vz-axis"/><line x1="34" y1="10" x2="34" y2="92" class="vz-axis"/><text x="${W - 10}" y="106" class="vz-tick" text-anchor="end">time (s)</text><text x="6" y="14" class="vz-tick">v (m/s)</text><path data-ghost class="vz-ghost" d=""/><path data-vt class="vz-curve" d=""/></svg>`,
      `${specs.map(slider).join("")}<div class="vz-actions"><button type="button" class="btn btn-primary btn-sm" data-run>${icon("play")}<span>Run</span></button><button type="button" class="btn btn-ghost btn-sm" data-reset>${icon("refresh")}<span>Reset</span></button></div>`, "");
    const cart = el.querySelector("[data-cart]"), readout = el.querySelector(".vz-readout"), tl = el.querySelector("[data-tlabel]");
    const vt = el.querySelector("[data-vt]"), ghost = el.querySelector("[data-ghost]");
    const X = (x) => 20 + (clamp(x, 0, L) / L) * (W - 40);
    const physics = () => {
      const fmax = state.mu * state.m * g;
      const moving = state.F > fmax + 1e-9;
      const friction = state.mu > 0 ? (moving ? fmax : state.F) : 0;
      const Fnet = moving ? state.F - fmax : 0;
      return { fmax, friction, Fnet, a: Fnet / state.m, moving };
    };
    let raf = 0, t = 0, last = 0, lastRun = null;
    const arrow = (gEl, x0, y, len, cls) => { const line = gEl.querySelector("line"), head = gEl.querySelector("path"); const x1 = x0 + len; line.setAttribute("x1", x0); line.setAttribute("x2", x1); line.setAttribute("y1", y); line.setAttribute("y2", y); head.setAttribute("d", Math.abs(len) < 4 ? "" : `M${x1},${y}l${len > 0 ? -7 : 7},-5v10z`); gEl.style.display = Math.abs(len) < 1 ? "none" : ""; };
    const vScale = () => { const tmax = 4, vmax = Math.max(4, ...[physics().a * tmax, lastRun ? lastRun.a * tmax : 0]); return { tmax, vmax, TX: (tt) => 34 + (tt / tmax) * (W - 44), VY: (v) => 92 - (v / vmax) * 80 }; };
    function frame(tt) {
      const ph = physics(), x = 0.5 * ph.a * tt * tt, v = ph.a * tt;
      cart.setAttribute("transform", `translate(${X(x)},0)`);
      el.querySelector("[data-mlabel]").textContent = `${fmt(state.m, 1)} kg`;
      arrow(el.querySelector("[data-farrow]"), 26, 122, Math.min(90, state.F * 1.6), "");
      arrow(el.querySelector("[data-frarrow]"), -26, 138, -Math.min(90, ph.friction * 1.6), "");
      tl.textContent = `t = ${fmt(tt, 2)} s   v = ${fmt(v, 2)} m/s   x = ${fmt(Math.min(x, L), 2)} m`;
      const s = vScale();
      vt.setAttribute("d", `M${s.TX(0)},${s.VY(0)}L${s.TX(Math.min(tt, s.tmax))},${s.VY(ph.a * Math.min(tt, s.tmax))}`);
      ghost.setAttribute("d", lastRun ? `M${s.TX(0)},${s.VY(0)}L${s.TX(s.tmax)},${s.VY(lastRun.a * s.tmax)}` : "");
      return x >= L;
    }
    function readouts() {
      const ph = physics();
      readout.innerHTML = `<ul>
        <li>Weight W = mg = ${fmt(state.m, 1)} × ${g} = ${fmt(state.m * g, 1)} N</li>
        ${state.mu > 0 ? `<li>Maximum friction = μmg = ${fmt(state.mu, 2)} × ${fmt(state.m * g, 1)} = ${fmt(ph.fmax, 2)} N</li>` : ""}
        <li>Net force F<sub>net</sub> = ${state.mu > 0 ? `${fmt(state.F, 0)} − ${fmt(ph.moving ? ph.fmax : state.F, 2)} = ` : ""}<b>${fmt(ph.Fnet, 2)} N</b></li>
        <li>Acceleration a = F<sub>net</sub> ÷ m = ${fmt(ph.Fnet, 2)} ÷ ${fmt(state.m, 1)} = <b>${fmt(ph.a, 2)} m/s²</b></li>
        ${!ph.moving && state.F > 0 ? `<li>Friction balances the push, so the cart stays at rest.</li>` : ""}</ul>`;
      ctx.onState({ F: state.F, m: state.m, mu: state.mu, Fnet: Number(ph.Fnet.toFixed(4)), a: Number(ph.a.toFixed(4)) });
    }
    const stop = () => { cancelAnimationFrame(raf); raf = 0; };
    const reset = () => { stop(); t = 0; frame(0); };
    function run() {
      stop(); t = 0;
      const ph = physics();
      if (reduced()) { const tt = ph.a > 0 ? Math.min(4, Math.sqrt((2 * L) / ph.a)) : 4; frame(tt); lastRun = { a: ph.a }; ctx.onActivity?.({ kind: "run" }); return; }
      last = performance.now();
      const loop = (now) => { t += Math.min(0.05, (now - last) / 1000); last = now; const done = frame(t); if (done || t >= 4) { raf = 0; lastRun = { a: ph.a }; return; } raf = requestAnimationFrame(loop); };
      raf = requestAnimationFrame(loop);
      ctx.onActivity?.({ kind: "run" });
    }
    wireSliders(el, specs, state, () => { reset(); readouts(); });
    el.addEventListener("click", (e) => { if (e.target.closest("[data-run]")) run(); if (e.target.closest("[data-reset]")) reset(); });
    reset(); readouts();
    return { destroy: stop };
  }

  /* ======================= gear-train ======================= */
  /* params: { driver:[min,max,step,value] teeth, driven:[...], speed:[...] rpm, idler: true|false (offer the idler toggle) } */
  function gearPath(N, mod) {
    const r = (N * mod) / 2, ra = r + mod, rf = r - 1.25 * mod, p = (2 * Math.PI) / N;
    let d = "";
    for (let i = 0; i < N; i++) {
      const c = i * p, pts = [[rf, c - 0.5 * p], [rf, c - 0.27 * p], [ra, c - 0.13 * p], [ra, c + 0.13 * p], [rf, c + 0.27 * p], [rf, c + 0.5 * p]];
      pts.forEach(([rr, a], k) => { d += `${i === 0 && k === 0 ? "M" : "L"}${(rr * Math.cos(a)).toFixed(2)},${(rr * Math.sin(a)).toFixed(2)}`; });
    }
    return `${d}Z`;
  }
  function gearTrain(el, b, ctx) {
    const P = b.params || {};
    const specs = [spec("N1", "Driver teeth N₁", P.driver, [8, 48, 1, 16, "", 0]), spec("N2", "Driven teeth N₂", P.driven, [8, 48, 1, 32, "", 0]), spec("n1", "Driver speed n₁", P.speed, [10, 120, 5, 60, "rpm", 0])];
    const state = { idler: false, Ni: P.idlerTeeth || 12 }; specs.forEach((s) => (state[s.key] = s.value));
    const W = 360, H = 236;
    el.innerHTML = shell("vz-gears", `<svg viewBox="0 0 ${W} ${H}" class="vz-svg" role="img" aria-label="Meshing gears"><text data-glabel x="10" y="13" class="vz-tick"></text><g data-gears></g></svg>`,
      `${specs.map(slider).join("")}${P.idler !== false ? `<label class="vz-switch"><input type="checkbox" data-idler><span>Add an idler gear between them</span></label>` : ""}
       <div class="vz-actions"><button type="button" class="btn btn-ghost btn-sm" data-pause aria-pressed="false">${icon("clock")}<span>Pause</span></button></div>`, "");
    const host = el.querySelector("[data-gears]"), readout = el.querySelector(".vz-readout");
    let gears = [], raf = 0, paused = reduced(), theta1 = 0, last = 0;
    function layout() {
      host.textContent = "";
      const counts = state.idler ? [state.N1, state.Ni, state.N2] : [state.N1, state.N2];
      const total = counts.reduce((s, n) => s + n, 0) + 2.5 * counts.length;
      const mod = Math.min((W - 24) / total, (H - 64) / (Math.max(...counts) + 2.5));
      let x = 12;
      gears = counts.map((N, i) => {
        const r = (N * mod) / 2; x += r + mod; const cx = x; x += r + mod;
        const grp = svgEl("g", { class: `vz-gear ${i === 0 ? "is-driver" : i === counts.length - 1 ? "is-driven" : "is-idler"}` }, host);
        const rot = svgEl("g", {}, grp);
        svgEl("path", { d: gearPath(N, mod), class: "vz-gear-body" }, rot);
        svgEl("circle", { r: Math.max(3, mod * 1.2), class: "vz-gear-hub" }, rot);
        svgEl("line", { x1: 0, y1: 0, x2: r - 1.6 * mod, y2: 0, class: "vz-gear-mark" }, rot);
        svgEl("text", { y: r + mod + 14, class: "vz-tick", "text-anchor": "middle" }, grp).textContent = i === 0 ? `Driver · ${N}T` : i === counts.length - 1 ? `Driven · ${N}T` : `Idler · ${N}T`;
        grp.setAttribute("transform", `translate(${cx},${22 + (H - 64) / 2})`);
        return { N, rot, p: (2 * Math.PI) / N };
      });
      // Phase each gear so its teeth sit in the neighbour's gaps.
      gears[0].phase = 0;
      for (let i = 1; i < gears.length; i++) { const A = gears[i - 1], B = gears[i]; const fA = ((((0 - A.phase) / A.p) % 1) + 1) % 1; const fB = (((-fA + 0.5) % 1) + 1) % 1; B.phase = Math.PI - fB * B.p; }
      draw(0);
    }
    function draw(t1) {
      let th = t1;
      gears.forEach((G, i) => { if (i > 0) th = -th * gears[i - 1].N / G.N; const ang = (i === 0 ? t1 : th) + G.phase; G.rot.setAttribute("transform", `rotate(${(ang * 180) / Math.PI})`); });
    }
    function readouts() {
      const ratio = state.N2 / state.N1, n2 = state.n1 / ratio, same = state.idler;
      readout.innerHTML = `<ul>
        <li>Gear ratio = N₂ ÷ N₁ = ${state.N2} ÷ ${state.N1} = <b>${fmt(ratio, 3)}</b></li>
        <li>Driven speed n₂ = n₁ × N₁ ÷ N₂ = ${state.n1} × ${state.N1} ÷ ${state.N2} = <b>${fmt(n2, 2)} rpm</b></li>
        <li>Driven gear turns <b>${same ? "the same way as" : "the opposite way to"}</b> the driver${same ? " (the idler reverses direction twice)" : ""}.</li>
        <li>Ideal output torque = ${fmt(ratio, 3)} × input torque (${ratio > 1 ? "more torque, less speed" : ratio < 1 ? "more speed, less torque" : "no change"}).</li>
        ${same ? `<li>The idler (${state.Ni}T) changes direction only: the ratio still depends on N₁ and N₂ alone.</li>` : ""}</ul>`;
      el.querySelector("[data-glabel]").textContent = `Animation shown at ${fmt(Math.min(1, 60 / state.n1) * 100, 0)}% of real speed`;
      ctx.onState({ N1: state.N1, N2: state.N2, n1: state.n1, n2: Number(n2.toFixed(4)), ratio: Number(ratio.toFixed(4)), idler: state.idler, sameDirection: same });
    }
    function loop(now) {
      const dt = Math.min(0.05, (now - last) / 1000); last = now;
      const visualRpm = Math.min(state.n1, 60); // cap at 1 rev/s so teeth stay readable
      theta1 += (visualRpm / 60) * 2 * Math.PI * dt; draw(theta1);
      raf = requestAnimationFrame(loop);
    }
    const start = () => { if (raf || paused) return; last = performance.now(); raf = requestAnimationFrame(loop); };
    const stop = () => { cancelAnimationFrame(raf); raf = 0; };
    const pauseBtn = el.querySelector("[data-pause]");
    const syncPause = () => { pauseBtn.setAttribute("aria-pressed", String(paused)); pauseBtn.querySelector("span").textContent = paused ? "Play" : "Pause"; };
    wireSliders(el, specs, state, (k) => { if (k !== "n1") layout(); readouts(); });
    el.addEventListener("change", (e) => { if (e.target.matches("[data-idler]")) { state.idler = e.target.checked; layout(); readouts(); } });
    el.addEventListener("click", (e) => { if (e.target.closest("[data-pause]")) { paused = !paused; syncPause(); paused ? stop() : start(); } });
    layout(); readouts(); syncPause(); start();
    // Pause when scrolled away or the tab is hidden: saves battery on phones.
    const io = "IntersectionObserver" in window ? new IntersectionObserver(([en]) => (en.isIntersecting ? start() : stop())) : null; io?.observe(el);
    const vis = () => (document.hidden ? stop() : start()); document.addEventListener("visibilitychange", vis);
    return { destroy() { stop(); io?.disconnect(); document.removeEventListener("visibilitychange", vis); } };
  }

  /* ======================= projectile ======================= */
  function projectile(el, b, ctx) {
    const P = b.params || {}, g = P.g ?? 9.8;
    const specs = [spec("v", "Launch speed u", P.speed, [5, 40, 1, 20, "m/s", 0]), spec("deg", "Launch angle θ", P.angle, [5, 85, 1, 45, "°", 0])];
    const state = {}; specs.forEach((s) => (state[s.key] = s.value));
    const W = 360, H = 220, pad = 26;
    el.innerHTML = shell("vz-proj", `<svg viewBox="0 0 ${W} ${H}" class="vz-svg" role="img" aria-label="Projectile trajectory"><g data-axes></g><path data-ghost class="vz-ghost"/><path data-path class="vz-curve"/><circle data-ball r="6" class="vz-pt"/></svg>`,
      `${specs.map(slider).join("")}<div class="vz-actions"><button type="button" class="btn btn-primary btn-sm" data-launch>${icon("play")}<span>Launch</span></button></div>`, "");
    const pathEl = el.querySelector("[data-path]"), ball = el.querySelector("[data-ball]"), ghost = el.querySelector("[data-ghost]"), axes = el.querySelector("[data-axes]"), readout = el.querySelector(".vz-readout");
    const maxR = ((P.speed?.[1] ?? 40) ** 2) / g, maxH = maxR / 2;
    const X = (x) => pad + (x / maxR) * (W - 2 * pad), Y = (y) => H - pad - (y / maxH) * (H - 2 * pad);
    axes.innerHTML = `<line x1="${pad}" y1="${H - pad}" x2="${W - 8}" y2="${H - pad}" class="vz-axis"/><line x1="${pad}" y1="8" x2="${pad}" y2="${H - pad}" class="vz-axis"/><text x="${W - 8}" y="${H - 8}" class="vz-tick" text-anchor="end">horizontal distance (m)</text><text x="${pad + 4}" y="16" class="vz-tick">height (m)</text>`;
    const calc = () => { const th = (state.deg * Math.PI) / 180, ux = state.v * Math.cos(th), uy = state.v * Math.sin(th); const T = (2 * uy) / g; return { th, ux, uy, T, R: ux * T, Hm: (uy * uy) / (2 * g) }; };
    let raf = 0, prev = "";
    const curve = (c, tt) => { let d = ""; const n = 60; for (let i = 0; i <= n; i++) { const t = (Math.min(tt, c.T) * i) / n; d += `${i ? "L" : "M"}${X(c.ux * t).toFixed(1)},${Y(c.uy * t - 0.5 * g * t * t).toFixed(1)}`; } return d; };
    function readouts() {
      const c = calc();
      pathEl.setAttribute("d", curve(c, c.T)); ball.setAttribute("cx", X(0)); ball.setAttribute("cy", Y(0));
      readout.innerHTML = `<ul><li>uₓ = u cos θ = <b>${fmt(c.ux, 2)} m/s</b>, u_y = u sin θ = <b>${fmt(c.uy, 2)} m/s</b></li>
        <li>Time of flight T = 2u sin θ ÷ g = <b>${fmt(c.T, 2)} s</b></li><li>Maximum height H = u² sin²θ ÷ 2g = <b>${fmt(c.Hm, 2)} m</b></li>
        <li>Range R = u² sin 2θ ÷ g = <b>${fmt(c.R, 2)} m</b></li></ul>`;
      ctx.onState({ v: state.v, deg: state.deg, range: Number(c.R.toFixed(3)), height: Number(c.Hm.toFixed(3)), time: Number(c.T.toFixed(3)) });
    }
    function launch() {
      cancelAnimationFrame(raf); const c = calc(); ghost.setAttribute("d", prev); prev = curve(c, c.T);
      if (reduced()) { pathEl.setAttribute("d", prev); ball.setAttribute("cx", X(c.R)); ball.setAttribute("cy", Y(0)); return; }
      const t0 = performance.now(), speed = Math.max(1, c.T / 2.5);
      const loop = (now) => { const t = ((now - t0) / 1000) * speed; pathEl.setAttribute("d", curve(c, t)); const tt = Math.min(t, c.T); ball.setAttribute("cx", X(c.ux * tt)); ball.setAttribute("cy", Y(c.uy * tt - 0.5 * g * tt * tt)); if (t < c.T) raf = requestAnimationFrame(loop); };
      raf = requestAnimationFrame(loop);
      ctx.onActivity?.({ kind: "launch" });
    }
    wireSliders(el, specs, state, () => { cancelAnimationFrame(raf); readouts(); });
    el.addEventListener("click", (e) => { if (e.target.closest("[data-launch]")) launch(); });
    readouts();
    return { destroy: () => cancelAnimationFrame(raf) };
  }

  /* ======================= sequence (put the stages in order) ======================= */
  /* params: { prompt, items: [{ id, label, detail }] } listed in the correct order; shown shuffled. */
  function sequence(el, b, ctx) {
    const P = b.params || {}, correct = P.items.map((i) => i.id);
    let order = [...correct];
    for (let k = 0; k < 20 && order.join() === correct.join(); k++) order = order.map((v) => [Math.random(), v]).sort((x, y) => x[0] - y[0]).map(([, v]) => v);
    let checked = false, solved = false, tries = 0;
    const byId = Object.fromEntries(P.items.map((i) => [i.id, i]));
    const draw = (focusId) => {
      el.innerHTML = `<div class="vz vz-seq"><p class="vz-seq-prompt">${esc(P.prompt || "Put these in the right order.")}</p>
        <ol class="vz-seq-list">${order.map((id, i) => { const ok = checked && correct[i] === id; return `<li class="${checked ? (ok ? "is-ok" : "is-bad") : ""}" data-sid="${id}"><span class="vz-seq-n">${i + 1}</span><span class="vz-seq-label">${esc(byId[id].label)}${solved && byId[id].detail ? `<small>${esc(byId[id].detail)}</small>` : ""}</span>
          ${solved ? icon("check") : `<span class="vz-seq-btns"><button type="button" class="icon-btn" data-up="${id}" aria-label="Move ${esc(byId[id].label)} up" ${i === 0 ? "disabled" : ""}>${icon("chevron-up")}</button><button type="button" class="icon-btn" data-down="${id}" aria-label="Move ${esc(byId[id].label)} down" ${i === order.length - 1 ? "disabled" : ""}>${icon("chevron-down")}</button></span>`}</li>`; }).join("")}</ol>
        <div class="vz-seq-foot" aria-live="polite">${solved ? `<p class="vz-good">${icon("check-circle")}<b>Correct order${tries > 1 ? ` after ${tries} tries` : ""}.</b> Read why each stage comes where it does.</p>` : checked ? `<p class="vz-bad">${icon("info")}${order.filter((id, i) => correct[i] === id).length} of ${order.length} in the right place. Green ones are correct; move the others.</p><button type="button" class="btn btn-primary btn-sm" data-check-seq>Check again</button>` : `<button type="button" class="btn btn-primary btn-sm" data-check-seq>${icon("check")}<span>Check my order</span></button>`}</div></div>`;
      if (focusId) el.querySelector(`[data-sid="${focusId}"] [data-${focusId === "__" ? "x" : "up"}="${focusId}"]`)?.focus();
    };
    el.addEventListener("click", (e) => {
      const up = e.target.closest("[data-up]"), down = e.target.closest("[data-down]");
      if (up || down) { const id = (up || down).dataset[up ? "up" : "down"], i = order.indexOf(id), j = up ? i - 1 : i + 1; if (j < 0 || j >= order.length) return; [order[i], order[j]] = [order[j], order[i]]; checked = false; draw(); el.querySelector(`[data-sid="${id}"] [data-${up ? "up" : "down"}="${id}"]`)?.focus() || el.querySelector(`[data-sid="${id}"] button:not([disabled])`)?.focus(); ctx.onState({ order: order.join(","), solved }); return; }
      if (e.target.closest("[data-check-seq]")) { tries++; checked = true; solved = order.join() === correct.join(); draw(); ctx.onState({ order: order.join(","), solved, tries }); if (solved) ctx.onActivity?.({ kind: "sequence", correct: tries === 1, tries }); }
    });
    draw();
    return {};
  }

  /* ======================= derivation (step by step) ======================= */
  /* params: { steps: [{ math, why }] }  math is LaTeX (without $), why is a short markdown reason. */
  function derivation(el, b, ctx) {
    const steps = b.params?.steps || []; let shown = 1;
    const draw = () => {
      el.innerHTML = `<div class="vz vz-deriv"><ol class="vz-deriv-list">${steps.slice(0, shown).map((s, i) => `<li><div class="vz-deriv-math">${R.texText(`$$${s.math}$$`)}</div>${s.why ? `<p>${R.md(s.why).replace(/^<p>|<\/p>\s*$/g, "")}</p>` : ""}</li>`).join("")}</ol>
        <div class="vz-actions">${shown < steps.length ? `<button type="button" class="btn btn-soft btn-sm" data-dnext>${icon("eye")}<span>Next step (${shown + 1} of ${steps.length})</span></button><button type="button" class="btn btn-ghost btn-sm" data-dall>Show all</button>` : `<p class="vz-good">${icon("check-circle")}Derivation complete.</p>`}</div></div>`;
      R.math?.render?.(el);
      ctx.onState({ shown, complete: shown >= steps.length });
    };
    el.addEventListener("click", (e) => { if (e.target.closest("[data-dnext]")) { shown++; draw(); el.querySelector("[data-dnext]")?.focus(); } if (e.target.closest("[data-dall]")) { shown = steps.length; draw(); } });
    draw();
    return {};
  }

  /* ======================= formula (term-by-term breakdown) ======================= */
  /* params: { math: "F = ma", terms: [{ sym, name, unit, note }] } */
  function formula(el, b, ctx) {
    const P = b.params || {}; let on = 0; const seen = new Set([0]);
    const draw = () => {
      const t = P.terms[on];
      el.innerHTML = `<div class="vz vz-formula"><div class="vz-formula-math">${R.texText(`$$${P.math}$$`)}</div>
        <div class="vz-terms" role="tablist" aria-label="Terms in the formula">${P.terms.map((x, i) => `<button type="button" role="tab" class="vz-chip ${i === on ? "is-on" : ""}" aria-selected="${i === on}" data-term="${i}">${R.texText(`$${x.sym}$`)}</button>`).join("")}</div>
        <div class="vz-term" role="tabpanel"><b>${R.texText(`$${t.sym}$`)} · ${esc(t.name)}</b>${t.unit ? `<span>Unit: ${esc(t.unit)}</span>` : ""}${t.note ? `<p>${esc(t.note)}</p>` : ""}</div></div>`;
      R.math?.render?.(el);
      ctx.onState({ term: on, explored: seen.size, all: seen.size === P.terms.length });
    };
    el.addEventListener("click", (e) => { const c = e.target.closest("[data-term]"); if (!c) return; on = Number(c.dataset.term); seen.add(on); draw(); el.querySelector(`[data-term="${on}"]`)?.focus(); });
    draw();
    return {};
  }

  /* ======================= timeline ======================= */
  /* params: { events: [{ date, title, detail }] } in date order. */
  function timeline(el, b, ctx) {
    const ev = b.params?.events || []; let on = 0; const seen = new Set([0]);
    const draw = () => {
      el.innerHTML = `<div class="vz vz-time"><ol class="vz-time-track">${ev.map((x, i) => `<li><button type="button" class="vz-time-dot ${i === on ? "is-on" : ""} ${seen.has(i) ? "is-seen" : ""}" data-ev="${i}" aria-current="${i === on}"><b>${esc(x.date)}</b><span>${esc(x.title)}</span></button></li>`).join("")}</ol>
        <div class="vz-time-card"><b>${esc(ev[on].date)} · ${esc(ev[on].title)}</b><p>${esc(ev[on].detail)}</p>
        <div class="vz-actions"><button type="button" class="btn btn-ghost btn-sm" data-evprev ${on === 0 ? "disabled" : ""}>${icon("chevron-left")}<span>Earlier</span></button><button type="button" class="btn btn-soft btn-sm" data-evnext ${on === ev.length - 1 ? "disabled" : ""}><span>Later</span>${icon("chevron-right")}</button></div></div></div>`;
      ctx.onState({ event: on, explored: seen.size, all: seen.size === ev.length });
    };
    el.addEventListener("click", (e) => { const d = e.target.closest("[data-ev]"); let n = on; if (d) n = Number(d.dataset.ev); if (e.target.closest("[data-evprev]")) n = on - 1; if (e.target.closest("[data-evnext]")) n = on + 1; if (n !== on && ev[n]) { on = n; seen.add(on); draw(); } });
    draw();
    return {};
  }

  const WIDGETS = { graph, "force-cart": forceCart, "gear-train": gearTrain, projectile, sequence, derivation, formula, timeline };
  function mount(el, block, ctx = {}) {
    const fn = WIDGETS[block.widget];
    el.dataset.vzid = el.dataset.vzid || R.uid();
    if (!fn) { el.innerHTML = `<p class="muted small">This interactive isn't available in this version of Recalro.</p>`; return {}; }
    try { return fn(el, block, { onState: ctx.onState || (() => {}), onActivity: ctx.onActivity || (() => {}) }) || {}; }
    catch (err) { console.error(err); el.innerHTML = `<p class="muted small">This interactive couldn't load. The text description below covers the same idea.</p>`; return {}; }
  }
  R.viz = { mount, widgets: Object.keys(WIDGETS), compile };
})();
