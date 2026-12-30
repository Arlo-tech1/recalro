/* ==========================================================================
   Formula builder: tap tiles (or type) to build an expression with real fractions,
   powers, roots and brackets. No LaTeX, no typing syntax.

     const ed = R.formulaEditor(host, { lhs, keys, value, label, onChange, onEnter })
     ed.text()  -> "(m*a)/(2*t^2)" for marking      ed.save() -> plain data to restore

   A row is a list of parts: {s} symbol, {n} digits, {o} operator, {k:"frac",a,b},
   {k:"pow",a}, {k:"root",a}, {k:"par",a}, {k:"fn",f,a}. The caret is a row plus a
   position. Works with touch, mouse and a physical keyboard.
   ========================================================================== */
(function () {
  "use strict";
  const R = window.R, esc = R.esc, icon = R.icon;
  const GREEK = { rho: "ρ", mu: "μ", gamma: "γ", theta: "θ", pi: "π", alpha: "α", beta: "β", Delta: "Δ", omega: "ω", sigma: "σ", tau: "τ", eta: "η", lambda: "λ" };
  /* Small TeX symbols as HTML, so tiles and the builder show without waiting for KaTeX. */
  function symHTML(tex) {
    const f = tex.match(/^\\frac\{(.+)\}\{(.+)\}$/);
    if (f) return `<span class="fe-dy"><i>${esc(f[1])}</i><i>${esc(f[2])}</i></span>`;
    const t = tex.replace(/\\([A-Za-z]+)/g, (_, g) => GREEK[g] || g), m = t.match(/^(.+?)_\{?(\w+)\}?$/);
    return m ? `${esc(m[1])}<sub>${esc(m[2])}</sub>` : esc(t).replace(/'|&#39;/g, "′");
  }
  const OPS = { "+": ["+", "plus"], "-": ["−", "minus"], "*": ["×", "times"] };

  R.formulaEditor = function (host, { lhs = "", keys, value = null, label = "Your formula", onChange = () => {}, onEnter = () => {} }) {
    let row = value ? JSON.parse(JSON.stringify(value)) : [], at = null, undo = [], locked = false;
    const symName = Object.fromEntries(keys.symbols.map((s) => [s.s, s]));
    at = { row, i: row.length, up: null };
    const lhsHTML = lhs ? `<span class="fe-lhs">${R.texText(`$${lhs}$`)}</span><span class="fe-eq" aria-hidden="true">=</span>` : "";
    const tile = (attr, html, name, cls = "") => `<button type="button" class="fe-key ${cls}" ${attr} aria-label="${esc(name)}"><span class="fe-t">${html}</span></button>`;
    host.innerHTML = `<div class="fe">
      <div class="fe-screen" tabindex="0" role="textbox" aria-multiline="false" aria-label="${esc(label)}" aria-describedby="feHow"><span class="fe-line">${lhsHTML}<span class="fe-row" data-root></span></span></div>
      <p class="sr-only" id="feHow">Use the tiles below, or type. Slash makes a fraction, caret makes a power, arrow keys move.</p>
      <p class="sr-only" aria-live="polite" data-say></p>
      <div class="fe-keys" role="group" aria-label="Formula tiles">
        <div class="fe-syms">${keys.symbols.map((s) => tile(`data-sym="${esc(s.s)}"`, symHTML(s.tex), s.name && s.name !== s.s ? `${s.name}, ${s.s}` : s.s, "is-sym")).join("")}${keys.digits ? "" : keys.nums.map((n) => tile(`data-num="${n}"`, n, n, "is-num")).join("")}</div>
        ${keys.digits ? `<div class="fe-digits">${"1234567890".split("").map((n) => tile(`data-num="${n}"`, n, n, "is-num")).join("")}</div>` : ""}
        <div class="fe-ops">${keys.ops.map((o) => tile(`data-op="${o}"`, OPS[o][0], OPS[o][1])).join("")}
          ${tile('data-tpl="frac"', '<span class="fe-ic-frac"><i></i><i></i></span>', "fraction")}
          ${tile('data-tpl="pow"', 'x<sup>▫</sup>', "power")}
          ${keys.root ? tile('data-tpl="root"', "√", "square root") : ""}
          ${tile('data-tpl="par"', "( )", "brackets")}
          ${(keys.fns || []).map((f) => tile(`data-fn="${f}"`, f, f === "sin" ? "sine" : f === "cos" ? "cosine" : f === "tan" ? "tangent" : f === "sec" ? "secant" : f, "is-fn")).join("")}
        </div>
        <div class="fe-edit">${tile('data-act="left"', icon("chevron-left"), "move left")}${tile('data-act="right"', icon("chevron-right"), "move right")}${tile('data-act="undo"', icon("refresh", "fe-undo"), "undo")}${tile('data-act="clear"', "Clear", "clear")}${tile('data-act="back"', icon("arrow-left"), "delete", "is-back")}</div>
      </div></div>`;
    const screen = host.querySelector(".fe-screen"), rootEl = host.querySelector("[data-root]"), say = host.querySelector("[data-say]");

    /* ---------- Drawing ---------- */
    let rows = [];
    function rowHTML(r) {
      const id = rows.push(r) - 1, caret = at.row === r && !locked;
      const out = r.map((p, i) => (caret && at.i === i ? '<i class="fe-caret"></i>' : "") + partHTML(p, id, i));
      if (caret && at.i >= r.length) out.push('<i class="fe-caret"></i>');
      return `<span class="fe-r ${r.length ? "" : "is-empty"} ${caret ? "is-on" : ""}" data-r="${id}">${out.join("")}</span>`;
    }
    function partHTML(p, rid, i) {
      const a = `data-p="${rid}:${i}"`;
      if (p.s) return `<span class="fe-s" ${a}>${symHTML(symName[p.s]?.tex || p.s)}</span>`;
      if (p.n) return `<span class="fe-n" ${a}>${esc(p.n)}</span>`;
      if (p.o) return `<span class="fe-o" ${a}>${OPS[p.o][0]}</span>`;
      if (p.k === "frac") return `<span class="fe-f" ${a}><span class="fe-ft">${rowHTML(p.a)}</span><span class="fe-fb">${rowHTML(p.b)}</span></span>`;
      if (p.k === "pow") return `<sup class="fe-pw" ${a}>${rowHTML(p.a)}</sup>`;
      if (p.k === "root") return `<span class="fe-rt" ${a}><b>√</b><span>${rowHTML(p.a)}</span></span>`;
      if (p.k === "par") return `<span class="fe-pa" ${a}><b>(</b>${rowHTML(p.a)}<b>)</b></span>`;
      return `<span class="fe-pa" ${a}><b class="fe-fn">${p.f}</b><b>(</b>${rowHTML(p.a)}<b>)</b></span>`;
    }
    const words = (r) => r.map((p) => p.s ? symName[p.s]?.name || p.s : p.n || (p.o ? OPS[p.o][1] : p.k === "frac" ? `fraction ${words(p.a) || "blank"} over ${words(p.b) || "blank"}, end fraction` : p.k === "pow" ? `to the power ${words(p.a) || "blank"}` : p.k === "root" ? `square root of ${words(p.a) || "blank"}` : p.k === "par" ? `open bracket ${words(p.a) || "blank"} close bracket` : `${p.f} of ${words(p.a) || "blank"}`)).join(" ");
    const text = (r = row) => r.map((p, i) => {
      if (p.s) return ` ${p.s} `; if (p.n) return i && r[i - 1].n ? p.n : ` ${p.n}`; if (p.o) return p.o;
      if (p.k === "frac") return `((${text(p.a)})/(${text(p.b)}))`;
      if (p.k === "pow") return `^(${text(p.a)})`;
      return `${p.k === "root" ? "sqrt" : p.k === "fn" ? p.f : ""}(${text(p.a)})`;
    }).join("").trim();
    function draw(speak = true) {
      rows = [];
      rootEl.innerHTML = rowHTML(row);
      if (speak) say.textContent = words(row) || "Empty";
      rootEl.querySelector(".fe-caret")?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
      onChange(ed);
    }
    /* ---------- Editing ---------- */
    const kids = (p) => (p.k === "frac" ? [p.a, p.b] : p.k ? [p.a] : []);
    const parentOf = (target, r = row) => { for (let i = 0; i < r.length; i++) for (const k of kids(r[i])) { if (k === target) return { row: r, i, part: r[i], k }; const deep = parentOf(target, k); if (deep) return deep; } return null; };
    const keep = () => { undo.push(JSON.stringify(row)); if (undo.length > 40) undo.shift(); };
    const insert = (p, inside) => { keep(); at.row.splice(at.i, 0, p); if (inside) at = { row: inside, i: inside.length }; else at.i++; draw(); };
    const isAtom = (p) => p && !p.o;
    function template(k, f) {
      if (k === "pow") { if (!isAtom(at.row[at.i - 1]) || at.row[at.i - 1].k === "pow") return nudge(); const p = { k, a: [] }; return insert(p, p.a); }
      if (k === "frac") { // what you just wrote becomes the top
        keep();
        let j = at.i; while (j > 0 && isAtom(at.row[j - 1])) j--;
        const top = at.row.splice(j, at.i - j), p = { k, a: top, b: [] };
        at.row.splice(j, 0, p); at = { row: top.length ? p.b : p.a, i: 0 }; return draw();
      }
      const p = { k, a: [], ...(f ? { f } : {}) };
      insert(p, p.a);
    }
    const nudge = () => R.animate(screen, [{ transform: "translateX(0)" }, { transform: "translateX(-5px)" }, { transform: "translateX(5px)" }, { transform: "none" }], { duration: 220 });
    function back() {
      if (at.i > 0) {
        const p = at.row[at.i - 1];
        if (p.k && kids(p).some((k) => k.length)) { const last = kids(p).pop(); at = { row: last, i: last.length }; return draw(); }
        keep(); at.row.splice(at.i - 1, 1); at.i--; return draw();
      }
      const up = parentOf(at.row);
      if (!up) return;
      if (up.part.k === "frac" && at.row === up.part.b) { at = { row: up.part.a, i: up.part.a.length }; return draw(); }
      keep(); const inner = kids(up.part).flat(); up.row.splice(up.i, 1, ...inner); at = { row: up.row, i: up.i }; draw();
    }
    function move(d) {
      if (d > 0) {
        const p = at.row[at.i];
        if (p?.k) at = { row: p.a, i: 0 }; else if (p) at.i++;
        else { const up = parentOf(at.row); if (up) at = up.part.k === "frac" && at.row === up.part.a ? { row: up.part.b, i: 0 } : { row: up.row, i: up.i + 1 }; }
      } else {
        const p = at.row[at.i - 1];
        if (p?.k) { const k = kids(p).pop(); at = { row: k, i: k.length }; } else if (p) at.i--;
        else { const up = parentOf(at.row); if (up) at = up.part.k === "frac" && at.row === up.part.b ? { row: up.part.a, i: up.part.a.length } : { row: up.row, i: up.i }; }
      }
      draw();
    }
    const act = { left: () => move(-1), right: () => move(1), back, undo: () => { if (!undo.length) return nudge(); row = JSON.parse(undo.pop()); at = { row, i: row.length }; draw(); }, clear: () => { if (!row.length) return; keep(); row = []; at = { row, i: 0 }; draw(); } };
    host.addEventListener("click", (e) => {
      if (locked) return;
      const k = e.target.closest(".fe-key");
      if (k) {
        const d = k.dataset;
        if (d.sym) insert({ s: d.sym }); else if (d.num) insert({ n: d.num }); else if (d.op) insert({ o: d.op }); else if (d.tpl) template(d.tpl); else if (d.fn) template("fn", d.fn); else act[d.act]();
        return;
      }
      if (!e.target.closest(".fe-screen")) return;
      const p = e.target.closest("[data-p]"), r = e.target.closest("[data-r]");
      if (p && r) { const [rid, i] = p.dataset.p.split(":").map(Number), box = p.getBoundingClientRect(); if (rows[rid] && (rows[rid] === rows[+r.dataset.r] || !r.contains(p) )) at = { row: rows[rid], i: i + (e.clientX > box.left + box.width / 2 ? 1 : 0) }; else at = { row: rows[+r.dataset.r], i: rows[+r.dataset.r].length }; }
      else if (r) at = { row: rows[+r.dataset.r], i: rows[+r.dataset.r].length };
      else at = { row, i: row.length };
      draw(false);
    });
    /* Typing: letters match symbols (longest first: r then h then o gives rho). */
    let typed = "";
    screen.addEventListener("keydown", (e) => {
      if (locked || e.metaKey || e.ctrlKey || e.altKey) return;
      const k = e.key, done = () => { e.preventDefault(); e.stopPropagation(); };
      if (k === "Enter") { done(); typed = ""; return onEnter(); }
      if (k === "Backspace") { done(); typed = ""; return back(); }
      if (k === "ArrowLeft" || k === "ArrowRight") { done(); typed = ""; return move(k === "ArrowRight" ? 1 : -1); }
      if (k === "ArrowUp" || k === "ArrowDown") { const up = parentOf(at.row); if (up?.part.k === "frac") { done(); const to = k === "ArrowUp" ? up.part.a : up.part.b; at = { row: to, i: to.length }; draw(); } return; }
      if (k.length !== 1) return;
      if (/[0-9]/.test(k) && typed && Object.keys(symName).some((s) => s === typed + k)) { /* v then 1 is v1 */ }
      else if (/[0-9.]/.test(k)) { done(); typed = ""; return insert({ n: k }); }
      if (k === "/") { done(); typed = ""; return template("frac"); }
      if (k === "^") { done(); typed = ""; return template("pow"); }
      if (k === "(") { done(); typed = ""; return template("par"); }
      if (k === ")") { done(); typed = ""; const up = parentOf(at.row); if (up) { at = { row: up.row, i: up.i + 1 }; draw(); } return; }
      if ("+-*×−".includes(k)) { done(); typed = ""; return insert({ o: k === "×" ? "*" : k === "−" ? "-" : k }); }
      if (k === " ") { done(); typed = ""; const up = parentOf(at.row); if (up && at.i === at.row.length) { at = { row: up.row, i: up.i + 1 }; draw(); } return; }
      if (!/[a-zA-Z0-9]/.test(k)) return;
      done();
      typed += k;
      const names = [...Object.keys(symName), ...(keys.fns || []), ...(keys.root ? ["sqrt"] : [])];
      while (typed && !names.some((n) => n.startsWith(typed) || n.toLowerCase().startsWith(typed.toLowerCase()))) typed = typed.slice(1);
      const hit = names.find((n) => n === typed) || names.find((n) => n.toLowerCase() === typed.toLowerCase());
      if (!hit) return;
      const longer = names.some((n) => n !== hit && n.startsWith(hit));
      // "v" was placed and then "1" typed: replace it with v1.
      const shorter = names.find((n) => n !== hit && symName[n] && hit.startsWith(n) && at.row[at.i - 1]?.s === n);
      if (shorter && typed.length > 1) { at.row.splice(at.i - 1, 1); at.i--; }
      if (!longer) typed = "";
      if (hit === "sqrt") return template("root");
      if (symName[hit]) insert({ s: hit }); else template("fn", hit);
    });
    const ed = {
      text: () => text(), empty: () => !row.length, save: () => row, focus: () => screen.focus({ preventScroll: true }), say: () => words(row),
      lock(on, tone) { locked = on; host.querySelector(".fe").classList.toggle("is-locked", on); host.querySelector(".fe").classList.toggle("is-good", tone === "good"); host.querySelector(".fe").classList.toggle("is-bad", tone === "bad"); host.querySelector(".fe-keys").hidden = on; draw(false); },
    };
    draw(false);
    return ed;
  };
  R.formulaSymbol = symHTML;
})();
