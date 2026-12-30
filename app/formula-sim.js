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
  /* Numbers as plain text: 6 × 10²⁴ rather than 6e24. */
  const show = (v, sf) => M.show(v, sf).replace(/10\^(-?\d+)/, (_, e) => `10${[...e].map((c) => (c === "-" ? "⁻" : "⁰¹²³⁴⁵⁶⁷⁸⁹"[c])).join("")}`), short = (v) => (v !== 0 && (Math.abs(v) >= 1e5 || Math.abs(v) < 1e-3) ? show(v, 4) : String(v));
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
    /* ---------- General scenes: `map` in the formula says which symbol plays which part. ---------- */
    graph: {
      note: "The curve shows how the result changes as you move the first control.",
      draw(v, out, lim, f, P) {
        const k = Object.keys(lim)[0], [lo, hi] = lim[k], tree = M.parse(f.solve[f.sim.out], [...f.vars.map((x) => x.s), "x"]), [oLo, oHi] = P.range, top = oHi > 0 ? oHi * 1.06 : 0, bot = oLo < 0 ? oLo * 1.06 : 0;
        const X = (x) => 44 + ((x - lo) / (hi - lo)) * 280, Y = (y) => 142 - ((y - bot) / (top - bot || 1)) * 126;
        let d = "", up = false; for (let i = 0; i <= 90; i++) { const x = lo + ((hi - lo) * i) / 90, y = M.evaluate(tree, Z.env(f, { ...(f.sim.fixed || {}), ...v, [k]: x })); if (!Number.isFinite(y)) { up = false; continue; } d += `${up ? "L" : "M"}${X(x).toFixed(1)} ${clamp(Y(y), -20, 200).toFixed(1)}`; up = true; }
        const name = (s) => esc(f.vars.find((x) => x.s === s)?.name || s), px = X(v[k]).toFixed(1), py = clamp(Y(out), 4, 160).toFixed(1);
        return `<path class="fs-axis" d="M44 8V${Y(bot).toFixed(1)}M44 ${Y(0).toFixed(1)}H328"/><path class="fs-curve" d="${d}"/><path class="fs-dash" d="M${px} ${Y(0).toFixed(1)}V${py}M44 ${py}H${px}"/><circle class="fs-tip" cx="${px}" cy="${py}" r="6"/><text class="fs-name" x="186" y="164" text-anchor="middle">${name(k)}</text><text class="fs-name" transform="translate(16 78) rotate(-90)" text-anchor="middle">${name(f.sim.out)}</text>`;
      },
    },
    area: {
      note: "The shaded region is the area the integral adds up, from 0 to x.",
      draw(v, out, lim, f) {
        const s = f.sim, names = [...Object.keys(s.inputs), "x"], g = M.parse(s.f, names), hi = lim.x[1], ys = Array.from({ length: 41 }, (_, i) => M.evaluate(g, { ...v, x: (hi * i) / 40 })).filter(Number.isFinite), top = Math.max(1, ...ys), low = Math.min(0, ...ys);
        const X = (x) => 20 + (x / hi) * 304, Y = (y) => 150 - ((y - low) / (top - low)) * 136, line = (to) => { let d = ""; for (let i = 0; i <= 90; i++) { const x = (to * i) / 90, y = M.evaluate(g, { ...v, x }); if (Number.isFinite(y)) d += `${d ? "L" : "M"}${X(x).toFixed(1)} ${Y(y).toFixed(1)}`; } return d; };
        return `${v.x > 0 ? `<path class="fs-area" d="${line(v.x)}L${X(v.x).toFixed(1)} ${Y(0).toFixed(1)}L20 ${Y(0).toFixed(1)}Z"/>` : ""}<path class="fs-axis" d="M20 6V160M20 ${Y(0).toFixed(1)}H328"/><path class="fs-curve" d="${line(hi)}"/><path class="fs-tangent" d="M${X(v.x).toFixed(1)} ${Y(0).toFixed(1)}V${Y(M.evaluate(g, v)).toFixed(1)}"/>`;
      },
    },
    wave: {
      note: "The wave is slowed down so you can follow it.",
      draw(v, out, lim, f, P) { const A = 18 + 44 * (P("amp")?.f ?? 0.6), L = P("len") ? 60 + 150 * P("len").f : 190 - 130 * (P("freq")?.f ?? 0.4); this.g = { A, L, v: 26 + 60 * (P("speed")?.f ?? 0.4) }; return `<path class="fs-axis" d="M8 86H332"/><path class="fs-curve" data-w d=""/><path class="fs-dash" d="M${(170 - L / 2).toFixed(1)} 160H${(170 + L / 2).toFixed(1)}m0 -5v10M${(170 - L / 2).toFixed(1)} 155v10"/><text class="fs-name" x="170" y="152" text-anchor="middle">one wavelength</text>`; },
      tick(t, svg, v, s) { const { A, L, v: sp } = this.g; let d = ""; for (let x = 8; x <= 332; x += 4) d += `${d ? "L" : "M"}${x} ${(80 - Math.min(A, 58) * Math.sin((2 * Math.PI * (x - 170 + L / 4 - (s.still ? 0 : t * sp))) / L)).toFixed(1)}`; svg.querySelector("[data-w]").setAttribute("d", d); },
    },
    spring: {
      note: "The stretch is drawn larger than life.",
      draw(v, out, lim, f, P) { this.g = { x: 14 + 62 * (P("ext")?.f ?? 0.4), m: 24 + 18 * (P("load")?.f ?? 0.4), T: P("period") ? Math.max(0.25, P("period").v) : 0, k: 2 + 3 * (P("stiff")?.f ?? 0.4) }; return `<path class="fs-frame" d="M110 14H230"/><path class="fs-dash" d="M196 ${62}h58"/><g data-s></g>`; },
      tick(t, svg, v, s) { const { x, m, T, k } = this.g, y = 48 + x + (T && !s.still ? 15 * Math.sin((2 * Math.PI * t) / T) : 0), n = 8; let d = "M170 14v8"; for (let i = 1; i <= n; i++) d += `L${i % 2 ? 184 : 156} ${(22 + ((y - 30) * (i - 0.5)) / n).toFixed(1)}`; svg.querySelector("[data-s]").innerHTML = `<path class="fs-spring" style="stroke-width:${k.toFixed(1)}" d="${d}L170 ${(y - 8).toFixed(1)}V${y.toFixed(1)}"/><rect class="fs-body" x="${170 - m / 2}" y="${y.toFixed(1)}" width="${m}" height="${m}" rx="6"/>`; },
    },
    circuit: {
      note: "The dots stand for charge moving round the circuit. Real charge drifts far more slowly.",
      draw(v, out, lim, f, P) { const R1 = P("R"), n = 16; this.g = { I: 0.15 + 1.6 * (P("I")?.f ?? 0.4) }; const glow = (P("P")?.f ?? P("I")?.f ?? 0.4); return `<rect class="fs-wire" x="50" y="34" width="240" height="104" rx="10"/><g data-dots>${Array.from({ length: n }, () => '<circle class="fs-dot" r="4"/>').join("")}</g><rect class="fs-soft" x="36" y="62" width="28" height="48"/><path class="fs-frame" d="M34 74H66M42 84H58"/><text class="fs-name" x="20" y="60">+</text>
        <circle class="fs-glow" cx="170" cy="34" r="${(12 + 20 * glow).toFixed(1)}" style="opacity:${(0.12 + 0.5 * glow).toFixed(2)}"/><rect class="fs-body" x="${170 - (18 + 30 * (R1?.f ?? 0.4))}" y="22" width="${36 + 60 * (R1?.f ?? 0.4)}" height="24" rx="6"/>${R1 ? `<text class="fs-label" x="170" y="39">${show(R1.v)} ${esc(R1.u)}</text>` : ""}`; },
      tick(t, svg, v, s) { const dots = svg.querySelectorAll(".fs-dot"), per = 688; dots.forEach((c, i) => { let p = ((s.still ? 0 : t * 46 * this.g.I) + (i * per) / dots.length) % per, x, y; if (p < 240) { x = 50 + p; y = 34; } else if (p < 344) { x = 290; y = 34 + p - 240; } else if (p < 584) { x = 290 - (p - 344); y = 138; } else { x = 50; y = 138 - (p - 584); } c.setAttribute("cx", x.toFixed(1)); c.setAttribute("cy", y.toFixed(1)); }); },
    },
    orbit: {
      note: "Sizes and distances are not to scale.",
      draw(v, out, lim, f, P) { const r = 34 + 40 * (P("r")?.f ?? 0.5), M1 = 12 + 12 * (P("M")?.f ?? 0.5); this.g = { r, w: 0.5 + 2.2 * (P("speed")?.f ?? 0.4), a: 10 + 24 * (P("force")?.f ?? 0.4) }; return `<circle class="fs-dash" cx="170" cy="85" r="${r.toFixed(1)}"/><circle class="fs-soft" cx="170" cy="85" r="${M1.toFixed(1)}"/><g data-o></g>`; },
      tick(t, svg, v, s) { const { r, w, a } = this.g, th = s.still ? -0.8 : t * w, x = 170 + r * Math.cos(th), y = 85 + r * Math.sin(th), q = Math.min(a, r - 14); svg.querySelector("[data-o]").innerHTML = `<path class="fs-arrow" d="M${x.toFixed(1)} ${y.toFixed(1)}L${(x - q * Math.cos(th)).toFixed(1)} ${(y - q * Math.sin(th)).toFixed(1)}"/><circle class="fs-body" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="9"/>`; },
    },
    triangle: {
      note: "Drawn to fit the space. The proportions are right, the scale changes.",
      draw(v, out, lim, f, P) {
        const a = P("a"), b = P("b"), q = P("q"), A = a?.v ?? 1, B = b?.v ?? 1, th = q ? (q.v * Math.PI) / 180 : Math.PI / 2, top = [B * Math.cos(th), B * Math.sin(th)], xs = [0, A, top[0]], w = Math.max(...xs) - Math.min(...xs), k = Math.min(230 / w, 118 / Math.max(top[1], 0.01)), ox = 170 - ((Math.max(...xs) + Math.min(...xs)) / 2) * k, X = (x) => ox + x * k, Y = (y) => 142 - y * k;
        const lab = (x, y, s) => (s ? `<text class="fs-name" x="${x.toFixed(1)}" y="${y.toFixed(1)}" text-anchor="middle">${esc(s)}</text>` : ""), say = (p) => (p ? `${show(p.v)}${p.u ? ` ${p.u}` : ""}` : "");
        return `<path class="fs-tri" d="M${X(0).toFixed(1)} ${Y(0)}L${X(A).toFixed(1)} ${Y(0)}L${X(top[0]).toFixed(1)} ${Y(top[1]).toFixed(1)}Z"/>${lab(X(A / 2), 160, say(a))}${lab(X(top[0] / 2) - 22, Y(top[1] / 2), say(b))}${q ? lab(X(0) + 34, Y(0) - 8, `${show(q.v)}°`) : `<path class="fs-frame is-thin" d="M${(X(0) + 12).toFixed(1)} ${Y(0)}v-12h-12"/>`}${P("c") ? lab(X((A + top[0]) / 2) + 24, Y(top[1] / 2) - 4, say(P("c"))) : ""}`;
      },
    },
    gas: {
      note: "A few particles stand for a very large number.",
      draw(v, out, lim, f, P) { const h = 34 + 84 * (P("V")?.f ?? 0.55), n = Math.round(8 + 22 * (P("n")?.f ?? 0.45)), y = 152 - h; this.g = { h, y, sp: 0.4 + 1.8 * (P("T")?.f ?? 0.45), n }; const L = 8 + 22 * (P("P")?.f ?? 0.4); return `<path class="fs-frame" d="M100 14V154H240V14"/><rect class="fs-body" x="103" y="${(y - 14).toFixed(1)}" width="134" height="12" rx="4"/>${[130, 170, 210].map((x) => arrow(x, y - 18 - L, L, "fs-arrow", "y")).join("")}<g>${Array.from({ length: n }, () => '<circle class="fs-dot" r="4"/>').join("")}</g>`; },
      tick(t, svg, v, s) { const { h, y, sp } = this.g, tri = (x) => { const m = ((x % 2) + 2) % 2; return m < 1 ? m : 2 - m; }; svg.querySelectorAll(".fs-dot").forEach((c, i) => { const k = s.still ? 0 : t * sp; c.setAttribute("cx", (108 + 124 * tri(k * (0.35 + ((i * 7) % 5) / 9) + i * 0.37)).toFixed(1)); c.setAttribute("cy", (y + 6 + (h - 12) * tri(k * (0.3 + ((i * 3) % 7) / 11) + i * 0.61)).toFixed(1)); }); },
    },
    beaker: {
      note: "The dots stand for dissolved particles.",
      draw(v, out, lim, f, P) { const h = 30 + 84 * (P("V")?.f ?? 0.6), n = Math.round(3 + 42 * (P("n")?.f ?? 0.4)), y = 150 - h, c = clamp(P("c")?.f ?? n / 45, 0, 1); return `<rect class="fs-liquid" x="112" y="${y.toFixed(1)}" width="116" height="${h.toFixed(1)}" style="opacity:${(0.18 + 0.6 * c).toFixed(2)}"/><path class="fs-frame" d="M106 22h4V144q0 8 8 8H222q8 0 8-8V22h4"/><g>${Array.from({ length: n }, (_, i) => `<circle class="fs-dot" r="3.4" cx="${(120 + ((i * 61.8) % 100)).toFixed(1)}" cy="${(y + 8 + ((i * 38.2) % Math.max(8, h - 16))).toFixed(1)}"/>`).join("")}</g>`; },
    },
    bar: {
      note: "The change in shape is drawn much larger than life.",
      draw(v, out, lim, f, P) {
        const F = P("F")?.f ?? 0.5, e = P("ext")?.f ?? F, L = 120 + 60 * (P("L")?.f ?? 0.4), w = 16 + 26 * (P("w")?.f ?? 0.4);
        if (f.sim.shape === "bend") { const d = 6 + 58 * e, y = 52; return `<rect class="fs-soft" x="30" y="16" width="20" height="110"/><path class="fs-beam" style="stroke-width:${w.toFixed(1)}" d="M50 ${y}Q${50 + L * 0.7} ${y} ${50 + L} ${(y + d).toFixed(1)}"/><path class="fs-dash" d="M50 ${y}H${70 + L}"/>${arrow(50 + L - 4, y + d - w / 2 - 26 * F - 14, 26 * F + 10, "fs-arrow", "y")}`; }
        if (f.sim.shape === "twist") { const a = 0.9 * e; return `<rect class="fs-soft" x="30" y="26" width="18" height="118"/><rect class="fs-body" x="48" y="${85 - w}" width="${L}" height="${w * 2}" rx="4"/><ellipse class="fs-soft" cx="${48 + L}" cy="85" rx="${w * 0.45}" ry="${w}"/><path class="fs-arrow" d="M${48 + L} 85L${(48 + L + w * 0.42 * Math.sin(a)).toFixed(1)} ${(85 - w * Math.cos(a)).toFixed(1)}"/><path class="fs-arrow" d="M${66 + L} ${85 + w}q${14 + 16 * F} -${w} 0 -${w * 2}m0 0l-2 9m2-9l9 2"/>`; }
        const x = 46 * e; return `<rect class="fs-soft" x="30" y="40" width="18" height="90"/><rect class="fs-ghost" x="48" y="${85 - w / 2}" width="${L}" height="${w}"/><rect class="fs-body" x="48" y="${(85 - w / 2 + 2 * e).toFixed(1)}" width="${(L + x).toFixed(1)}" height="${(w - 4 * e).toFixed(1)}" rx="3"/>${arrow(50 + L + x, 85, 16 + 34 * F, "fs-arrow")}<path class="fs-dash" d="M${48 + L} 118h${x.toFixed(1)}m0 -5v10M${48 + L} 113v10"/>`;
      },
    },
    bars: {
      note: "Each bar is measured against its own largest value here.",
      draw(v, out, lim, f, P) { const list = [...Object.keys(lim), f.sim.out].slice(0, 4), gap = 152 / list.length; return list.map((k, i) => { const p = P.of(k), y = 8 + i * gap, last = i === list.length - 1, name = f.vars.find((x) => x.s === k)?.name || k; return `<text class="fs-name" x="14" y="${(y + 10).toFixed(1)}">${esc(Z.cap(name))}</text><rect class="fs-soft" x="14" y="${(y + 15).toFixed(1)}" width="312" height="${Math.min(16, gap - 22).toFixed(1)}" rx="5"/><rect class="${last ? "fs-body" : "fs-bar"}" x="14" y="${(y + 15).toFixed(1)}" width="${(6 + 306 * p.f).toFixed(1)}" height="${Math.min(16, gap - 22).toFixed(1)}" rx="5"/>`; }).join(""); },
    },
    chance: {
      note: "100 equally likely results. The filled ones are the event.",
      draw(v, out, lim, f, P) { const n = Math.round(100 * clamp(out, 0, 1)), a = P("a") ? Math.round(100 * clamp(P("a").v, 0, 1)) : 0; return Array.from({ length: 100 }, (_, i) => `<circle class="${i < n ? "fs-tip" : i < a ? "fs-half" : "fs-none"}" cx="${62 + (i % 20) * 11.4}" cy="${46 + Math.floor(i / 20) * 20}" r="4.6"/>`).join("") + `<text class="fs-name" x="170" y="22" text-anchor="middle">${n} in 100</text>`; },
    },
    ray: {
      note: "The dashed line is the normal, at right angles to the surface.",
      draw(v, out, lim, f, P) { const q1 = P("in")?.v ?? 40, q2 = P("out")?.v ?? 25, a = (q1 * Math.PI) / 180, b = (q2 * Math.PI) / 180, ok = Number.isFinite(b), L = 74; return `<rect class="fs-liquid" x="8" y="85" width="324" height="78" style="opacity:.3"/><path class="fs-axis" d="M8 85H332"/><path class="fs-dash" d="M170 10V160"/><path class="fs-ray" d="M${(170 - L * Math.sin(a) * 1.05).toFixed(1)} ${(85 - L * Math.cos(a)).toFixed(1)}L170 85${ok ? `L${(170 + L * Math.sin(b)).toFixed(1)} ${(85 + L * Math.cos(b)).toFixed(1)}` : `L${(170 + L * Math.sin(a)).toFixed(1)} ${(85 - L * Math.cos(a)).toFixed(1)}`}"/><text class="fs-name" x="${q1 > 60 ? 60 : 118}" y="30">${show(q1)}°</text><text class="fs-name" x="186" y="152">${ok ? `${show(q2)}°` : "All of it reflects"}</text>`; },
    },
  };

  R.formulaSim = function (host, f, { done = [], onTask = () => {}, tasks = true } = {}) {
    const s = f.sim, scene = SCENES[s.scene], keys = Object.keys(s.inputs), area = s.scene === "area", curve = s.scene === "curve" || area, names = [...keys, "x"];
    const tree = curve ? M.parse(s.df, names) : M.parse(f.solve[s.out], [...f.vars.map((v) => v.s), "x"]);
    const V = (k) => f.vars.find((v) => v.s === k) || { tex: k, name: k === "x" ? "position" : k === "k" ? "constant" : k, unit: "" };
    const val = Object.fromEntries(keys.map((k) => [k, s.inputs[k][3]])), met = new Set(done);
    const outV = curve ? { tex: area ? "\\text{area}" : "\\text{slope}", name: area ? "area" : "slope", unit: "" } : V(s.out);
    const calc = () => { const y = M.evaluate(tree, curve ? val : Z.env(f, { ...(s.fixed || {}), ...val })); return !curve && V(s.out).deg ? (y * 180) / Math.PI : y; };
    const goal = (t) => t.label || `Make the ${outV.name} ${Array.isArray(t.out) ? `between ${show(t.out[0])} and ${show(t.out[1])}` : `${show(t.out, 6)}${outV.unit ? ` ${outV.unit}` : ""}`}`;
    const hit = (t, o) => (t.out == null || (Array.isArray(t.out) ? o >= t.out[0] - 1e-9 && o <= t.out[1] + 1e-9 : Math.abs(o - t.out) <= Math.max(Math.abs(t.out) * 0.01, 1e-6))) && Object.entries(t.need || {}).every(([k, [a, b]]) => val[k] >= a - 1e-9 && val[k] <= b + 1e-9);
    const fixed = Object.entries(s.fixed || {}).filter(([, v]) => v).map(([k, v]) => `${V(k).name} ${show(v, 6)} ${V(k).unit}`);
    host.innerHTML = `<div class="fs">
      <div class="fs-stage"><svg viewBox="0 0 340 170" role="img" aria-label="Demonstration: ${esc(f.name)}"></svg></div>
      <p class="fs-out" aria-live="polite"><span>${esc(Z.cap(outV.name))}</span><b data-out></b></p>
      <div class="fs-eq" data-eq></div>
      <div class="fs-ctl">${keys.map((k) => { const [lo, hi, st, d] = s.inputs[k], v = V(k); return `<label class="fs-range"><span><i>${R.formulaSymbol(v.tex)}</i>${esc(Z.cap(v.name))}<b data-v="${k}"></b></span><input type="range" min="${lo}" max="${hi}" step="${st}" value="${d}" data-in="${k}"></label>`; }).join("")}</div>
      ${tasks ? `<ul class="fs-tasks" aria-label="Try these">${s.tasks.map((t, i) => `<li data-task="${i}"><span class="fs-tick-ic">${icon("check")}</span><span>${R.texText(goal(t))}</span></li>`).join("")}</ul>` : ""}
      <p class="fs-look">${icon("eye")}<span>${R.texText(s.look)}</span></p>
      <p class="fs-note">${esc(scene.note)}${fixed.length ? ` Kept the same: ${esc(fixed.join(", "))}.` : ""}</p></div>`;
    const svg = host.querySelector("svg"), st = { still: R.reducedMotion(), span: (v) => scene.span?.(v, out, s.inputs) };
    /* P("role") gives a mapped symbol's value and how far along its scale it is (0 to 1). */
    const range = (() => { if (curve) return [0, 1]; const ends = keys.map((k) => { const [lo, hi] = s.inputs[k]; return [lo, lo + (hi - lo) / 4, (lo + hi) / 2, hi - (hi - lo) / 4, hi]; }), idx = keys.map(() => 0); let a = Infinity, b = -Infinity; for (;;) { const y = M.evaluate(tree, Z.env(f, { ...(s.fixed || {}), ...Object.fromEntries(keys.map((k, i) => [k, ends[i][idx[i]]])) })); const z = V(s.out).deg ? (y * 180) / Math.PI : y; if (Number.isFinite(z)) { a = Math.min(a, z); b = Math.max(b, z); } let i = 0; while (i < idx.length && ++idx[i] >= 5) idx[i++] = 0; if (i >= idx.length) break; } return a <= b ? [a, b] : [0, 1]; })();
    const of = (k) => { const u = V(k).unit; return k === s.out ? { v: out, u, f: fr(out, range) } : k in val ? { v: val[k], u, f: fr(val[k], s.inputs[k]) } : { v: s.fixed?.[k] ?? V(k).const, u, f: 0.5 }; };
    const P = Object.assign((role) => (s.map?.[role] ? of(s.map[role]) : null), { of, range });
    let out = 0, raf = 0, start = performance.now(), visible = true, eqTimer = 0;
    function draw() {
      out = calc();
      svg.innerHTML = scene.draw(val, out, s.inputs, f, P);
      scene.tick?.((performance.now() - start) / 1000, svg, val, st, out);
      host.querySelector("[data-out]").textContent = `${show(out, 4)}${outV.unit ? ` ${outV.unit}` : ""}`;
      keys.forEach((k) => { const u = V(k).unit; host.querySelector(`[data-v="${k}"]`).textContent = `${short(val[k])}${u === "°" ? "°" : u ? ` ${u}` : ""}`; host.querySelector(`[data-in="${k}"]`).setAttribute("aria-valuetext", `${short(val[k])} ${u}`); });
      // KaTeX redraws are the heaviest part, so wait for the slider to settle.
      clearTimeout(eqTimer); eqTimer = setTimeout(() => { const box = host.querySelector("[data-eq]"); if (!box) return; const tex = area ? `\\int_0^{x} ${M.toTex(M.parse(s.f, names))}\\,dx = ${M.toTex(tree)}` : curve ? `\\frac{d}{dx}\\left(${M.toTex(M.parse(s.f, names))}\\right) = ${M.toTex(tree)}` : `${outV.tex} = ${Z.tex(f, f.solve[s.out])}`; if (box.dataset.t !== tex) { box.dataset.t = tex; box.innerHTML = R.texText(`$${tex}$`); } }, 60);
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
