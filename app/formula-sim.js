/* ==========================================================================
   Interactive demonstrations for Formula Quest. One small SVG scene per kind of
   formula, driven by the formula itself: move a control and both the picture and
   the substituted equation change.

     R.formulaSim(host, formula, { tasks, done, onTask }) -> { stop }

   Scenes are simplified drawings, not scale models; each states so. Motion stops
   for students who prefer reduced motion, and when the scene is off screen.
   ========================================================================== */
(function () {
  "use strict";
  const R = window.R, M = window.RecalroFormulaMath, Z = window.RecalroFormulaQuiz, esc = R.esc, icon = R.icon;
  const clamp = R.clamp, fr = (v, [lo, hi]) => (hi === lo ? 0.5 : clamp((v - lo) / (hi - lo), 0, 1));
  const arrow = (x, y, len, cls, dir = "x") => (Math.abs(len) < 3 ? "" : dir === "x" ? `<path class="${cls}" d="M${x} ${y}h${len}m0 0l${-Math.sign(len) * 8} -6m${Math.sign(len) * 8} 6l${-Math.sign(len) * 8} 6"/>` : `<path class="${cls}" d="M${x} ${y}v${len}m0 0l-6 ${-Math.sign(len) * 8}m6 ${Math.sign(len) * 8}l6 ${-Math.sign(len) * 8}"/>`);

  /* Each scene: draw(values, out, lim) -> SVG inside 0 0 340 170, and an optional tick(t, svg, values). */
  const SCENES = {
    track: {
      note: "The cart's movement is shown on a shortened scale.",
      draw(v, out, lim, f) {
        const size = v.m != null ? 0.75 + 0.5 * fr(v.m, lim.m) : 1;
        return `<line class="fs-ground" x1="14" y1="128" x2="326" y2="128"/>${Array.from({ length: 13 }, (_, i) => `<line class="fs-tick" x1="${20 + i * 25}" y1="128" x2="${20 + i * 25}" y2="${i % 4 ? 133 : 138}"/>`).join("")}
          <g data-cart><g transform="scale(${size.toFixed(2)})"><rect class="fs-body" x="-24" y="-34" width="48" height="22" rx="7"/><path class="fs-glass" d="M-10 -34l6 -11h13l7 11z"/><circle class="fs-wheel" cx="-13" cy="-8" r="8"/><circle class="fs-wheel" cx="13" cy="-8" r="8"/></g></g><g data-arrow></g>`;
      },
      tick(t, svg, v, s) {
        const T = 3.2, p = s.still ? 1 : (t % (T + 0.9)) / T, q = Math.min(1, p);
        // Shape of the motion: starting speed plus constant acceleration, scaled to the track.
        const u = v.u ?? (v.a != null || v.t == null ? 0 : 1), a = v.a ?? (v.v != null && v.u != null && v.t ? (v.v - v.u) / v.t : 0), dur = v.t ?? 1;
        let k = q, sp = v.v ?? 1;
        if (v.u != null || v.a != null) { const end = u * dur + 0.5 * a * dur * dur, tt = q * dur; k = Math.abs(end) > 1e-6 ? (u * tt + 0.5 * a * tt * tt) / end : 0; sp = u + a * tt; }
        const reach = s.span(v), x = 40 + clamp(k, -0.1, 1.1) * reach;
        svg.querySelector("[data-cart]").setAttribute("transform", `translate(${x.toFixed(1)} 128)`);
        svg.querySelector("[data-arrow]").innerHTML = arrow(x, 74, clamp(sp * 2.4, -60, 60), "fs-arrow");
      },
      span: (v, out, lim) => 60 + 190 * (v.s != null ? fr(v.s, [0, lim.s?.[1] || 60]) : v.v != null && v.m != null ? fr(v.v, [0, 12]) : fr(Math.abs(out), [0, 60])),
    },
    push: {
      note: "The arrow's length shows the size of the force.",
      draw(v, out, lim) {
        const m = v.m != null ? 34 + 40 * fr(v.m, [0, lim.m[1]]) : 52, F = v.F != null ? fr(v.F, [0, lim.F[1]]) : clamp(Math.abs(out) / 200, 0, 1), q = v.q || 0, L = 14 + 66 * F, rad = (q * Math.PI) / 180, x = 150, y = 132 - m / 2;
        const bx = x + m / 2 + 4, ex = bx + Math.cos(rad) * L, ey = y - Math.sin(rad) * L;
        const move = v.s != null ? 70 * fr(v.s, [0, lim.s[1]]) : 0;
        return `<line class="fs-ground" x1="14" y1="132" x2="326" y2="132"/><g data-box>${move ? `<rect class="fs-ghost" x="${x - m / 2 - move}" y="${132 - m}" width="${m}" height="${m}" rx="8"/><path class="fs-dash" d="M${x - move} 146H${x}"/>` : ""}<rect class="fs-body" x="${x - m / 2}" y="${132 - m}" width="${m}" height="${m}" rx="8"/><text class="fs-label" x="${x}" y="${132 - m / 2 + 5}">${v.m != null ? `${v.m} kg` : ""}</text></g>
          ${F > 0.01 ? `<path class="fs-arrow" d="M${bx} ${y}L${ex.toFixed(1)} ${ey.toFixed(1)}"/><circle class="fs-tip" cx="${ex.toFixed(1)}" cy="${ey.toFixed(1)}" r="5"/><text class="fs-name" x="${(ex + 10).toFixed(1)}" y="${(ey + 4).toFixed(1)}">F</text>` : ""}${q ? `<path class="fs-dash" d="M${bx} ${y}h54"/><text class="fs-name" x="${bx + 26}" y="${y + 16}">${q}°</text>` : ""}`;
      },
      tick(t, svg, v, s, out) { if (v.t != null || v.q != null) return; const a = clamp(out, 0, 30), p = s.still ? 0 : (t % 2.4) / 2.4; svg.querySelector("[data-box]").setAttribute("transform", `translate(${(p * p * a * 2.2).toFixed(1)} 0)`); },
    },
    lift: {
      note: "The load's size and height follow your values.",
      draw(v, out, lim) {
        const m = v.m != null ? 26 + 26 * fr(v.m, [0, lim.m[1]]) : 36, h = v.h != null ? 96 * fr(v.h, [0, lim.h[1]]) : 70, y = 146 - h;
        return `<line class="fs-ground" x1="40" y1="146" x2="300" y2="146"/><path class="fs-frame" d="M120 146V20H226V32"/><path class="fs-rope" data-rope d="M226 32V${y - m}"/><rect class="fs-body" data-load x="${226 - m / 2}" y="${y - m}" width="${m}" height="${m}" rx="6"/>${h > 6 && v.h != null ? `<path class="fs-dash" d="M276 146V${y}"/><text class="fs-name" x="284" y="${146 - h / 2 + 4}">${v.h} m</text>` : ""}`;
      },
      tick(t, svg, v, s) { if (v.t == null) return; const p = s.still ? 1 : Math.min(1, (t % (v.t / 3 + 1)) / (v.t / 3)), dy = 70 * p, L = svg.querySelector("[data-load]"); L.setAttribute("y", 110 - dy); svg.querySelector("[data-rope]").setAttribute("d", `M226 32V${110 - dy}`); },
    },
    tank: {
      note: "A darker liquid is denser.",
      draw(v, out, lim) {
        const rho = v.rho ?? (v.V ? v.m / v.V : 1000), dark = 0.25 + 0.55 * clamp((rho - 300) / 1200, 0, 1), h = v.h != null ? 110 * fr(v.h, [0, lim.h[1]]) : v.V != null ? 30 + 80 * fr(v.V, [0, lim.V[1]]) : 84, top = 148 - h, deep = v.h != null ? 10 + 44 * fr(v.h, [0, lim.h[1]]) : 0;
        return `<rect class="fs-liquid" x="92" y="${top}" width="156" height="${h}" style="opacity:${dark.toFixed(2)}"/><path class="fs-frame" d="M90 28V150H250V28"/><path class="fs-wave" d="M92 ${top}h156"/>${v.h ? `${arrow(170, 146 - deep, deep, "fs-arrow", "y")}<path class="fs-dash" d="M272 ${top}V148"/><text class="fs-name" x="280" y="${(top + 148) / 2 + 4}">${v.h} m</text>` : `<text class="fs-label is-dark" x="170" y="${148 - h / 2 + 5}">${Math.round(rho)} kg/m³</text>`}`;
      },
    },
    press: {
      note: "The arrows show how the force is shared across the surface.",
      draw(v, out, lim) {
        const w = 40 + 190 * fr(v.A, [0, lim.A[1]]), L = 14 + 40 * fr(v.F, [0, lim.F[1]]), n = Math.max(2, Math.round(w / 24)), deep = clamp(out / 700, 1, 22);
        return `<rect class="fs-soft" x="24" y="${116}" width="292" height="40" rx="6"/><rect class="fs-body" x="${170 - w / 2}" y="${92 + deep}" width="${w}" height="24" rx="6"/>${Array.from({ length: n }, (_, i) => arrow(170 - w / 2 + (w * (i + 0.5)) / n, 86 + deep - L, L, "fs-arrow", "y")).join("")}`;
      },
    },
    pipe: {
      note: "The dots are carried along by the flow. Speeds are slowed down so you can follow them.",
      draw(v, out, lim) {
        const D = (A) => 26 + 58 * Math.sqrt(A / 0.1), one = v.D != null ? 26 + 70 * fr(v.D, [0, lim.D[1]]) : 0, d1 = v.A1 != null ? D(v.A1) : one || 66, d2 = v.A2 != null ? D(v.A2) : one || 40, up = v.h2 ? 44 * fr(v.h2, [0, lim.h2[1]]) : 0, y1 = 88 + up / 2, y2 = 88 - up / 2;
        this.g = { d1, d2, y1, y2 };
        return `<path class="fs-pipe" d="M8 ${y1 - d1 / 2}H136C164 ${y1 - d1 / 2} 172 ${y2 - d2 / 2} 200 ${y2 - d2 / 2}H332V${y2 + d2 / 2}H200C172 ${y2 + d2 / 2} 164 ${y1 + d1 / 2} 136 ${y1 + d1 / 2}H8Z"/><g data-dots>${Array.from({ length: 26 }, () => '<circle class="fs-dot" r="3.2"/>').join("")}</g>${v.D == null ? `<text class="fs-name" x="60" y="${y1 - d1 / 2 - 8}">1</text><text class="fs-name" x="270" y="${y2 - d2 / 2 - 8}">2</text>` : ""}`;
      },
      tick(t, svg, v, s, out) {
        const { d1, d2, y1, y2 } = this.g, dots = svg.querySelectorAll(".fs-dot"), Re = v.D != null ? out : 0, v1 = v.v1 ?? v.v ?? 1, v2 = v.v2 ?? (v.A2 != null ? out : v1), time = s.still ? 0 : t;
        dots.forEach((c, i) => {
          const lane = ((i % 5) - 2) / 2.6, L1 = 170 / Math.max(0.2, v1), L2 = 170 / Math.max(0.2, v2), per = L1 + L2, ph = ((time * 9 + (i / 26) * per * 1.0001 + (i % 5) * per * 0.13) % per);
          const x = ph < L1 ? (ph / L1) * 170 : 170 + ((ph - L1) / L2) * 170, k = clamp((x - 136) / 64, 0, 1), e = k * k * (3 - 2 * k);
          const wild = Re > 2000 ? clamp((Re - 2000) / 2500, 0.15, 1) * d1 * 0.22 * Math.sin(time * 7 + i * 2.3 + x / 13) : 0;
          c.setAttribute("cx", x.toFixed(1)); c.setAttribute("cy", clamp(y1 + (y2 - y1) * e + lane * (d1 + (d2 - d1) * e) * 0.5 + wild, y1 + (y2 - y1) * e - (d1 + (d2 - d1) * e) / 2 + 5, y1 + (y2 - y1) * e + (d1 + (d2 - d1) * e) / 2 - 5).toFixed(1));
        });
      },
    },
    curve: {
      note: "The orange line touches the curve and has the same slope.",
      draw(v, out, lim, f) {
        const s = f.sim, names = [...Object.keys(s.inputs), "x"], F = M.parse(s.f, names), [lo, hi] = lim.x, pad = 0.3, W = 340, H = 170, Y = 4, X = (x) => ((x - lo + pad) / (hi - lo + 2 * pad)) * W, P = (y) => H / 2 - (y / Y) * (H / 2 - 6);
        let d = "", up = false;
        for (let i = 0; i <= 170; i++) { const x = lo - pad + (i / 170) * (hi - lo + 2 * pad), y = M.evaluate(F, { ...v, x }); if (!Number.isFinite(y) || Math.abs(y) > Y * 1.6) { up = false; continue; } d += `${up ? "L" : "M"}${X(x).toFixed(1)} ${P(y).toFixed(1)}`; up = true; }
        const y0 = M.evaluate(F, v), sx = W / (hi - lo + 2 * pad), sy = (H / 2 - 6) / Y, dx = 52 / Math.hypot(sx, out * sy) , x1 = v.x - dx, x2 = v.x + dx;
        return `<path class="fs-axis" d="M0 ${P(0)}H${W}M${X(0)} 0V${H}"/><path class="fs-curve" d="${d}"/>${Math.abs(y0) <= Y * 1.05 ? `<path class="fs-tangent" d="M${X(x1).toFixed(1)} ${P(y0 - out * dx).toFixed(1)}L${X(x2).toFixed(1)} ${P(y0 + out * dx).toFixed(1)}"/><circle class="fs-tip" cx="${X(v.x).toFixed(1)}" cy="${P(y0).toFixed(1)}" r="6"/>` : `<text class="fs-name" x="${W / 2}" y="22" text-anchor="middle">This point is off the graph. The slope is still right.</text>`}`;
      },
    },
  };

  R.formulaSim = function (host, f, { done = [], onTask = () => {}, tasks = true } = {}) {
    const s = f.sim, scene = SCENES[s.scene], keys = Object.keys(s.inputs), curve = s.scene === "curve", names = [...keys, "x"];
    const tree = curve ? M.parse(s.df, names) : M.parse(f.solve[s.out], [...f.vars.map((v) => v.s), "x"]);
    const V = (k) => f.vars.find((v) => v.s === k) || { tex: k, name: k === "x" ? "position" : k === "k" ? "constant" : k, unit: "" };
    const val = Object.fromEntries(keys.map((k) => [k, s.inputs[k][3]])), met = new Set(done);
    const outV = curve ? { tex: "\\text{slope}", name: "slope", unit: "" } : V(s.out);
    const calc = () => M.evaluate(tree, curve ? val : Z.env(f, { ...(s.fixed || {}), ...val }));
    const goal = (t) => t.label || `Make the ${outV.name} ${Array.isArray(t.out) ? `between ${M.show(t.out[0])} and ${M.show(t.out[1])}` : `${M.show(t.out, 6)}${outV.unit ? ` ${outV.unit}` : ""}`}`;
    const hit = (t, o) => (t.out == null || (Array.isArray(t.out) ? o >= t.out[0] - 1e-9 && o <= t.out[1] + 1e-9 : Math.abs(o - t.out) <= Math.max(Math.abs(t.out) * 0.01, 1e-6))) && Object.entries(t.need || {}).every(([k, [a, b]]) => val[k] >= a - 1e-9 && val[k] <= b + 1e-9);
    const fixed = Object.entries(s.fixed || {}).filter(([, v]) => v).map(([k, v]) => `${V(k).name} ${M.show(v, 6)} ${V(k).unit}`);
    host.innerHTML = `<div class="fs">
      <div class="fs-stage"><svg viewBox="0 0 340 170" role="img" aria-label="Demonstration: ${esc(f.name)}"></svg></div>
      <p class="fs-out" aria-live="polite"><span>${esc(Z.cap(outV.name))}</span><b data-out></b></p>
      <div class="fs-eq" data-eq></div>
      <div class="fs-ctl">${keys.map((k) => { const [lo, hi, st, d] = s.inputs[k], v = V(k); return `<label class="fs-range"><span><i>${R.formulaSymbol(v.tex)}</i>${esc(Z.cap(v.name))}<b data-v="${k}"></b></span><input type="range" min="${lo}" max="${hi}" step="${st}" value="${d}" data-in="${k}"></label>`; }).join("")}</div>
      ${tasks ? `<ul class="fs-tasks" aria-label="Try these">${s.tasks.map((t, i) => `<li data-task="${i}"><span class="fs-tick-ic">${icon("check")}</span><span>${R.texText(goal(t))}</span></li>`).join("")}</ul>` : ""}
      <p class="fs-look">${icon("eye")}<span>${R.texText(s.look)}</span></p>
      <p class="fs-note">${esc(scene.note)}${fixed.length ? ` Kept the same: ${esc(fixed.join(", "))}.` : ""}</p></div>`;
    const svg = host.querySelector("svg"), st = { still: R.reducedMotion(), span: (v) => scene.span?.(v, out, s.inputs) };
    let out = 0, raf = 0, start = performance.now(), visible = true, eqTimer = 0;
    function draw() {
      out = calc();
      svg.innerHTML = scene.draw(val, out, s.inputs, f);
      scene.tick?.((performance.now() - start) / 1000, svg, val, st, out);
      host.querySelector("[data-out]").textContent = `${M.show(out, 4)}${outV.unit ? ` ${outV.unit}` : ""}`;
      keys.forEach((k) => { const u = V(k).unit; host.querySelector(`[data-v="${k}"]`).textContent = `${val[k]}${u === "°" ? "°" : u ? ` ${u}` : ""}`; host.querySelector(`[data-in="${k}"]`).setAttribute("aria-valuetext", `${val[k]} ${u}`); });
      // KaTeX redraws are the heaviest part, so wait for the slider to settle.
      clearTimeout(eqTimer); eqTimer = setTimeout(() => { const box = host.querySelector("[data-eq]"); if (!box) return; const tex = curve ? `\\frac{d}{dx}\\left(${M.toTex(M.parse(s.f, names))}\\right) = ${M.toTex(tree)}` : `${outV.tex} = ${Z.tex(f, f.solve[s.out])}`; if (box.dataset.t !== tex) { box.dataset.t = tex; box.innerHTML = R.texText(`$${tex}$`); } }, 60);
      s.tasks.forEach((t, i) => { if (!met.has(i) && moved && hit(t, out)) { met.add(i); onTask(i, met.size === s.tasks.length, host.querySelector(`[data-task="${i}"]`)); } host.querySelector(`[data-task="${i}"]`)?.classList.toggle("is-done", met.has(i)); });
    }
    let moved = false;
    host.addEventListener("input", (e) => { const k = e.target.dataset?.in; if (!k) return; val[k] = Number(e.target.value); moved = true; draw(); });
    draw();
    const io = "IntersectionObserver" in window ? new IntersectionObserver(([x]) => { visible = x.isIntersecting; }) : null;
    io?.observe(svg);
    let last = 0;
    const loop = (t) => { if (!svg.isConnected) return stop(); if (visible && !document.hidden && t - last > 32) { last = t; scene.tick(((t - start) / 1000), svg, val, st, out); } raf = requestAnimationFrame(loop); };
    if (scene.tick && !st.still) raf = requestAnimationFrame(loop);
    function stop() { cancelAnimationFrame(raf); clearTimeout(eqTimer); io?.disconnect(); }
    return { stop, done: () => met.size === s.tasks.length, met: () => [...met] };
  };
})();
