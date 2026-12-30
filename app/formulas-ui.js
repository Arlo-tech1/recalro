/* ==========================================================================
   Formula Quest screens: home, path, challenge player, formula page, revision.
   Loaded on first use by app/formulas.js, which owns progress and rewards.
   ========================================================================== */
(function () {
  "use strict";
  const R = window.R, F = R.formulas, Z = window.RecalroFormulaQuiz, X = F.rules, ui = R.ui, esc = R.esc, icon = R.icon, Q = F.state;
  const t = (s) => R.texText(s), tex = (s) => R.texText(`$${s}$`), big = (s) => `<div class="fq-formula" tabindex="-1">${R.math.texify(esc(`$$${s}$$`))}</div>`;
  const S = (id) => F.summary(id);
  const tutor = (ask) => `#/app/tutor?new=1&ask=${encodeURIComponent(ask)}`;
  const href = (r) => `#/app/formulas${r ? `/${r}` : ""}`;
  const pill = (m) => `<span class="fq-state is-${m.state}">${icon(F.STATES[m.state].icon)}${F.STATES[m.state].label}</span>`;
  const draftNote = () => (R.library.mode() === "preview" ? `<p class="fq-draft">${icon("info")}<span><b>Preview.</b> These formulas are drafts that no academic has checked yet. Students can't see them.</span></p>` : "");
  const unitState = (u) => F.group(u.formulas);
  const back = (route, label) => `<a class="lx-back" href="${href(route)}">${icon("chevron-left")}<span>${esc(label)}</span></a>`;
  const NODE = {
    learn: { icon: "bulb", label: "Learn it", verb: "Start", about: "See what it means, try a demonstration, then rebuild it once with help." },
    recall: { icon: "brain", label: "Recall it", verb: "Start", about: "Rebuild it from memory and name every symbol." },
    apply: { icon: "edit", label: "Use it", verb: "Start", about: "Rearrange it and solve problems with numbers." },
    sim: { icon: "sliders", label: "Experiment", verb: "Open", about: "Change the values and reach each target. Optional." },
    mixed: { icon: "cards", label: "Mix it up", verb: "Start", about: "A short mix of the formulas so far." },
    review: { icon: "refresh", label: "Unit review", verb: "Start", about: "Every formula in this unit, in a new order." },
    timed: { icon: "clock", label: "Quick fire", verb: "Start", about: "Answer as many as you can in 90 seconds. Optional." },
    mastery: { icon: "award", label: "Mastery challenge", verb: "Start", about: "10 questions with no hints. You need 80% to pass." },
    reward: { icon: "gem", label: "Unit milestone", verb: "Collect", about: "Your reward for passing the mastery challenge." },
  };
  const nodeTitle = (n, p) => (n.formula ? S(n.formula).name : n.kind === "sim" ? S(p.units[n.ui].sim).name : NODE[n.kind].label);

  /* Small original drawings, one per unit. Decorative only. */
  const ART = {
    "mechanics.motion": '<path d="M4 80h112"/><path class="a1" d="M56 66V46q0-8 8-8h10l8-14h16q8 0 11 8l5 14v20z"/><circle class="a1" cx="72" cy="69" r="10"/><circle class="a1" cx="100" cy="69" r="10"/><path class="a2" d="M8 34h32M18 50h24M4 66h38"/>',
    "mechanics.forces": '<rect class="a1" x="46" y="34" width="36" height="36" rx="8"/><path class="a2" d="M8 52h28m-9-8 9 8-9 8"/><path d="M20 78h92M92 30a30 30 0 0 1 0 44"/>',
    "mechanics.energy": '<path d="M6 78C24 78 24 20 44 20s22 48 40 48 16-22 32-22"/><circle class="a2" cx="44" cy="12" r="7"/><path class="a1" d="M36 78h16V46H36z"/>',
    "differentiation.basics": '<path d="M12 6v72h102"/><path class="a3" d="M18 72C50 72 74 50 100 10"/><path class="a2" d="M50 74 98 26"/><circle class="a1" cx="74" cy="50" r="6"/>',
    "differentiation.combine": '<rect x="18" y="10" width="84" height="68" rx="12"/><rect class="a1" x="34" y="24" width="52" height="40" rx="9"/><circle class="a2" cx="60" cy="44" r="10"/>',
    "differentiation.trig": '<circle class="a1" cx="28" cy="44" r="20"/><path class="a2" d="M28 44 42 30"/><path class="a3" d="M48 44c10-34 22-34 32 0s22 34 34 0"/>',
    "fluid-mechanics.statics": '<path class="a1" d="M24 36h72v42H24z"/><path d="M22 10v70h76V10"/><path class="a2" d="M60 44v24m-7-8 7 8 7-8"/>',
    "fluid-mechanics.flow": '<path class="a1" d="M4 20h40c16 0 16 14 32 14h40v22H76c-16 0-16 14-32 14H4z"/><g class="a2"><circle cx="20" cy="34" r="3"/><circle cx="30" cy="54" r="3"/><circle cx="60" cy="45" r="3"/><circle cx="84" cy="45" r="3"/><circle cx="106" cy="45" r="3"/></g>',
  };
  const art = (id, cls = "") => (ART[id] ? `<svg class="fq-art ${cls}" viewBox="0 0 120 88" aria-hidden="true">${ART[id]}</svg>` : "");

  /* ---------------- Starting a session ---------------- */
  const newSeed = () => Math.floor(Math.random() * 1e9) + 1;
  const weakestOf = (id) => { const last = {}; F.evidence(id).forEach((a) => { if (!a.retry) last[a.skill] = a; }); const bad = Object.values(last).filter((a) => !a.correct).sort((a, b) => b.at.localeCompare(a.at))[0]; if (bad) return bad.skill; const m = F.progress(id); return S(id).skills.filter((s) => m.solved[s] < 2).sort((a, b) => m.solved[a] - m.solved[b])[0] || null; };
  async function start(o) {
    const cur = Q().active;
    if (cur && cur.node !== (o.node || null) && cur.i > 0 && !(await R.confirm({ title: "Leave your unfinished challenge?", body: `You're ${cur.i} of ${cur.steps.length} steps into another challenge. Starting this one replaces it. Answers you've already given still count.`, confirmLabel: "Start the new one", cancelLabel: "Keep the old one" }))) return R.go("formulas/session");
    if (cur && o.node && cur.node === o.node && cur.i > 0) return R.go("formulas/session");
    const ids = o.formulas?.length ? o.formulas : [o.formula], maps = await Promise.all([...new Set(ids.map((id) => S(id).path))].map(F.bundle));
    const fs = ids.map((id) => maps.map((m) => m.get(id)).find(Boolean)), seed = o.seed || newSeed();
    let steps;
    if (o.kind === "learn") steps = [{ t: "discover", f: ids[0] }, { t: "understand", f: ids[0] }, { t: "sim", f: ids[0] }, ...Z.plan("learn", fs, seed).map((s) => ({ t: "q", ...s }))];
    else if (o.kind === "sim") steps = ids.map((id) => ({ t: "sim", f: id }));
    else steps = Z.plan(o.kind, fs, seed, { weakest: Object.fromEntries(ids.map((id) => [id, weakestOf(id)]).filter(([, s]) => s)) }).map((s) => ({ t: "q", ...s }));
    if (o.kind === "learn" && Q().nodes[o.node] === undefined) Q().nodes[o.node] = { opened: new Date().toISOString() };
    Q().active = { id: R.uid(), kind: o.kind, node: o.node || null, path: o.path || S(ids[0]).path, unit: o.unit || null, formula: o.formula || null, subject: S(ids[0]).subject, title: o.title, places: o.places || null, steps, i: 0, answers: [], retries: 0, hint: false, startedAt: new Date().toISOString(), before: Object.fromEntries([...new Set(ids)].map((id) => [id, F.progress(id).state])) };
    R.save();
    R.go("formulas/session");
  }
  const startNode = (p, n) => start({ kind: n.kind, node: n.id, path: p.id, unit: n.unit, formula: n.formula || null, formulas: n.kind === "sim" ? p.units[n.ui].formulas.slice(Math.max(0, p.units[n.ui].formulas.indexOf(p.units[n.ui].sim) - 1)).slice(0, 3) : n.formula ? [n.formula] : n.formulas, title: n.formula ? `${NODE[n.kind].label}: ${S(n.formula).name}` : `${NODE[n.kind].label}: ${p.units[n.ui].title}` });
  const startRevision = (ids) => start({ kind: "revise", formulas: ids.slice(0, 5), title: "Formula revision" });
  const startFocus = (id) => start({ kind: "focus", formula: id, formulas: [id], title: `Practise: ${S(id).name}` });
  /* The same five questions all day: formulas already met, or the first unit if nothing is. */
  function startDaily() {
    const met = Object.keys(F.index().formulas).filter((id) => F.progress(id).solo > 0), seed = R.hash(`fq${R.dayKey()}`);
    if (!met.length) return;
    const ids = met.map((id) => [R.hash(id + R.dayKey()), id]).sort((a, b) => a[0] - b[0]).slice(0, 5).map((x) => x[1]);
    return start({ kind: "daily", formulas: ids, seed, title: "Daily formula challenge" });
  }
  const canDaily = () => Object.keys(F.index().formulas).some((id) => F.progress(id).solo > 0);
  /* Skipping ahead: a question on every formula before the chosen node. Passing marks them placed, never mastered. */
  function startPlacement(p, nodes, n) {
    const upto = nodes.indexOf(n), skip = nodes.slice(0, upto).filter((x) => !x.optional && x.kind !== "reward" && !F.nodeDone(x.id));
    const ids = [...new Set(skip.flatMap((x) => (x.formula ? [x.formula] : x.formulas || [])))];
    return start({ kind: "placement", formulas: ids, path: p.id, unit: n.unit, places: skip.map((x) => x.id), title: "Placement challenge" });
  }

  /* ---------------- Home ---------------- */
  function pathCard(p) {
    const g = F.group(F.pathFormulas(p)), { current } = F.pathNodes(p);
    return `<a class="fq-path-card tone-${p.tone}" href="${href(`path/${p.id}`)}">${art(p.units[0].id)}<span class="eyebrow">${esc(p.subjectTitle)}</span><b>${esc(p.section)}</b><small>${esc(p.description)}</small>
      <span class="fq-path-meta">${ui.progress(g.pct, { size: "thin", label: `${p.section} progress` })}<span>${g.pct ? `${g.pct}% · ${g.mastered} of ${g.total} mastered` : `${R.plural(g.total, "formula")} in ${R.plural(p.units.length, "unit")}`}${!current && g.pct ? " · path finished" : ""}</span></span></a>`;
  }
  function home(view) {
    const st = F.stats(), nx = F.next(), due = F.due(), weak = F.weak(), miss = F.mistakes(), active = Q().active, q = Q(), daily = q.daily[R.dayKey()];
    const recent = Object.keys(F.index().formulas).map((id) => ({ id, m: F.progress(id) })).filter((x) => x.m.state === "mastered").sort((a, b) => (b.m.lastAt || "").localeCompare(a.m.lastAt || "")).slice(0, 4);
    const saved = Object.keys(q.bookmarks).filter(S), started = st.answers > 0 || nx;
    const xp = [...new Set(F.paths().map((p) => p.subject))].map((s) => ({ s, title: F.paths().find((p) => p.subject === s).subjectTitle, xp: F.formulaXP(s) })).filter((x) => x.xp).sort((a, b) => b.xp - a.xp);
    const row = (id, right) => `<li><a class="fq-row" href="${href(`formula/${id}`)}"><span class="fq-row-tex">${tex(S(id).tex)}</span><span class="fq-row-t"><b>${esc(S(id).name)}</b>${right}</span>${icon("chevron-right")}</a></li>`;
    let lead;
    if (active) lead = `<section class="fq-lead"><div><p class="eyebrow">Unfinished challenge</p><h2>${esc(active.title)}</h2><p>${active.i} of ${active.steps.length} steps done. It continues where you stopped.</p><div class="fq-lead-act">${ui.link("Continue", "formulas/session", { size: "lg", iconRight: "arrow-right" })}</div></div>${art(active.unit || F.path(active.path)?.units[0].id)}</section>`;
    else if (nx) { const u = nx.p.units[nx.current.ui]; lead = `<section class="fq-lead"><div><p class="eyebrow">Continue ${esc(nx.p.section)}</p><h2>${esc(nodeTitle(nx.current, nx.p))}</h2><p>${NODE[nx.current.kind].about}</p>${ui.progress(F.group(F.pathFormulas(nx.p)).pct, { label: `${nx.p.section} progress` })}<div class="fq-lead-act">${ui.btn(NODE[nx.current.kind].label, { size: "lg", iconRight: "arrow-right", attrs: "data-fq-next" })}${ui.link("See the path", `formulas/path/${nx.p.id}`, { tone: "ghost", size: "lg" })}</div></div>${art(u.id)}</section>`; }
    else lead = `<section class="fq-lead"><div><p class="eyebrow">Start here</p><h2>Learn formulas you can rebuild, not just recognise</h2><p>See what a formula means, take it apart, put it back together, then use it. Recalro brings it back just before you'd forget.</p><div class="fq-lead-act">${ui.btn("Try your first formula", { size: "lg", iconRight: "arrow-right", attrs: "data-fq-first" })}</div></div>${art(F.paths()[0].units[0].id)}</section>`;
    const tiles = started ? `<div class="fq-tiles">
        <button type="button" class="fq-tile" data-fq-daily ${daily || !canDaily() ? "disabled" : ""}><span class="fq-tile-ic is-orange">${icon("zap")}</span><span><b>Daily challenge</b><small>${daily ? `Done today: ${daily.score} of ${daily.total}` : canDaily() ? "5 questions, new every day" : "Opens after your first recall"}</small></span></button>
        <a class="fq-tile" href="${href("revision")}"><span class="fq-tile-ic">${icon("refresh")}</span><span><b>Revision</b><small>${due.length ? `${R.plural(due.length, "formula")} due now` : "Nothing due right now"}</small></span></a></div>` : "";
    view.innerHTML = `<div class="fq fq-home">${ui.header({ title: "Formula Quest", desc: "Understand, rebuild and use the formulas behind your courses.",
      actions: started ? `<ul class="fq-stats" aria-label="Your formula progress"><li>${icon("flame")}<b>${st.streak.current}</b><span>day streak</span></li><li>${icon("check")}<b>${st.understood}</b><span>understood</span></li><li>${icon("award")}<b>${st.mastered}</b><span>mastered</span></li></ul>` : "" })}
      ${draftNote()}${lead}${tiles}
      <section class="fq-sec"><h2>Paths</h2><div class="fq-paths">${F.paths().map(pathCard).join("")}</div></section>
      ${weak.length || miss.length ? `<section class="fq-sec"><h2>Worth another look</h2><ul class="fq-list">${(weak.length ? weak : [...new Map(miss.map((m) => [m.formula, m])).values()].map((m) => ({ id: m.formula, errors: 1, attempts: 1 }))).slice(0, 4).map((w) => row(w.id, `<small>${weak.length ? `${w.errors} wrong in your last ${w.attempts} answers` : "You missed this last time"}</small>`)).join("")}</ul></section>` : ""}
      ${recent.length ? `<section class="fq-sec"><h2>Recently mastered</h2><ul class="fq-list">${recent.map((x) => row(x.id, pill(x.m))).join("")}</ul></section>` : ""}
      ${saved.length ? `<section class="fq-sec"><h2>Bookmarked</h2><ul class="fq-list">${saved.slice(0, 6).map((id) => row(id, pill(F.progress(id)))).join("")}</ul></section>` : ""}
      ${xp.length || q.records.run ? `<section class="fq-sec"><h2>Your numbers</h2><dl class="fq-nums">${xp.map((x) => `<div><dt>${esc(x.title)} XP</dt><dd>${R.fmt(x.xp)}</dd></div>`).join("")}${q.records.run ? `<div><dt>Longest run of right answers</dt><dd>${q.records.run.value}</dd></div>` : ""}<div><dt>Best formula streak</dt><dd>${R.plural(st.streak.best, "day")}</dd></div></dl></section>` : ""}</div>`;
    view.addEventListener("click", (e) => {
      if (e.target.closest("[data-fq-next]")) return startNode(nx.p, nx.current);
      if (e.target.closest("[data-fq-daily]")) return startDaily();
      if (e.target.closest("[data-fq-first]")) return R.go(`formulas/path/${F.paths()[0].id}`);
    });
  }

  /* ---------------- Path ---------------- */
  const STEP = 118, TOP = 104, SWAY = [0, 58, 82, 58, 0, -58, -82, -58];
  function unitHTML(p, u, ui_, nodes) {
    const mine = nodes.filter((n) => n.ui === ui_), first = nodes.indexOf(mine[0]);
    const cur = mine.findIndex((n) => n.current), room = cur > 0 ? 34 : 0; // space for the "Start" flag under the label above it
    const pos = mine.map((n, i) => ({ x: SWAY[(first + i) % 8], y: TOP + i * STEP + (i >= cur ? room : 0) })), H = TOP + mine.length * STEP + room;
    const curve = pos.map((a, i) => (i ? `C${160 + pos[i - 1].x} ${pos[i - 1].y + STEP / 2} ${160 + a.x} ${a.y - STEP / 2} ${160 + a.x} ${a.y}` : `M${160 + a.x} ${a.y}`));
    let last = -1; mine.forEach((n, i) => { if (["done", "placed", "mastered", "revise"].includes(n.state)) last = i; });
    const upto = last < 0 ? "" : curve.slice(0, Math.min(mine.length, last + 2)).join("");
    const g = unitState(u);
    // Drawings sit where the path swings away from them.
    const arts = pos.map((a, i) => (Math.abs(a.x) === 82 && i % 8 === (2 - (first % 8) + 8) % 8 ? { y: a.y, side: a.x > 0 ? "left" : "right" } : null)).filter(Boolean).slice(0, 1);
    return `<section class="fq-unit tone-${p.tone}" data-unit="${ui_}" aria-labelledby="fqU${ui_}">
      <header class="fq-unit-head"><div><p>${esc(p.section)} · Unit ${ui_ + 1} of ${p.units.length}</p><h2 id="fqU${ui_}">${esc(u.title)}</h2></div><button type="button" class="fq-units-btn" data-units aria-label="All units and formulas">${icon("map")}</button></header>
      <p class="fq-unit-goal">${esc(u.goal)}${g.understood ? ` <b>${g.understood} of ${g.total} understood</b>` : ""}</p>
      <ol class="fq-trail" style="height:${H}px"><svg class="fq-line" viewBox="0 0 320 ${H}" width="320" height="${H}" aria-hidden="true"><path d="${curve.join("")}"/>${upto ? `<path class="is-done" d="${upto}"/>` : ""}</svg>
        ${arts.map((a) => `<li class="fq-trail-art is-${a.side}" style="top:${a.y - 44}px" aria-hidden="true">${art(u.id)}</li>`).join("")}
        ${mine.map((n, i) => { const title = nodeTitle(n, p), word = { done: "completed", placed: "skipped by placement", mastered: "mastered", revise: "needs revision", open: n.current ? "next step" : n.optional ? "optional" : "available", locked: "locked" }[n.state];
          return `<li class="fq-stop" style="top:${pos[i].y}px;--x:${pos[i].x}px"><button type="button" class="fq-node is-${n.state} k-${n.kind} ${n.current ? "is-current" : ""}" data-node="${esc(n.id)}" aria-label="${esc(`${n.formula ? `${NODE[n.kind].label}: ` : ""}${title}, ${word}`)}">
            <span class="fq-cap">${icon(n.state === "locked" ? "lock" : n.state === "revise" ? "refresh" : ["done", "mastered"].includes(n.state) && n.kind !== "reward" && n.kind !== "mastery" ? "check" : NODE[n.kind].icon)}</span></button>
            ${n.current ? `<span class="fq-here" aria-hidden="true">${Q().active?.node === n.id ? "Continue" : "Start"}</span>` : ""}
            <span class="fq-stop-t" aria-hidden="true">${n.kind === "learn" ? `<b>${esc(title)}</b>` : `<span>${NODE[n.kind].label}</span>`}${n.rec?.stars && n.kind !== "learn" && n.state !== "locked" ? `<i class="fq-stars">${icon("star").repeat(n.rec.stars)}</i>` : ""}</span></li>`; }).join("")}</ol></section>`;
  }
  function pathPage(view, id) {
    const p = F.path(id);
    if (!p) { view.innerHTML = ui.empty({ icon: "map", title: "This path isn't available", action: ui.link("All paths", "formulas") }); return; }
    const { nodes, current } = F.pathNodes(p), all = F.pathFormulas(p), g = F.group(all), due = F.due().filter((i) => all.includes(i)), st = F.streak();
    view.innerHTML = `<div class="fq fq-path"><div class="fq-main">
        <div class="fq-top">${back("", "Formula Quest")}<ul class="fq-mini"><li data-tip="Formula streak">${icon("flame")}<b>${st.current}</b><span class="sr-only">day formula streak</span></li><li data-tip="Formula XP in ${esc(p.subjectTitle)}">${icon("bolt")}<b>${R.fmt(F.formulaXP(p.subject))}</b><span class="sr-only">formula XP</span></li></ul></div>
        <h1 class="sr-only">${esc(p.section)} path</h1>${draftNote()}
        ${p.units.map((u, i) => unitHTML(p, u, i, nodes)).join("")}
        ${current ? "" : `<p class="fq-end">${icon("flag")}<span><b>You've reached the end of this path.</b> Keep it with revision when formulas fall due.</span></p>`}</div>
      <aside class="fq-side" aria-label="Progress and revision">
        <section class="card"><div class="fq-side-ring">${ui.ring(g.pct, { size: 76, label: `${g.pct}%`, aria: `${p.section} ${g.pct}% complete` })}<div><h2>${esc(p.section)}</h2><p>${g.mastered} of ${g.total} mastered</p></div></div></section>
        ${due.length ? `<section class="card"><h2>Due for revision</h2><p>${due.slice(0, 3).map((i) => esc(S(i).name)).join(", ")}${due.length > 3 ? " and more" : ""}</p>${ui.btn(`Revise ${R.plural(Math.min(5, due.length), "formula")}`, { tone: "soft", icon: "refresh", attrs: "data-revise" })}</section>` : ""}
        <section class="card"><h2>Formulas</h2><ul class="fq-side-list">${all.map((i) => `<li><a href="${href(`formula/${i}`)}"><span>${esc(S(i).name)}</span>${pill(F.progress(i))}</a></li>`).join("")}</ul></section></aside></div>`;
    const focus = () => { const el = view.querySelector(".fq-node.is-current"); if (el) { const y = el.getBoundingClientRect().top + window.scrollY - window.innerHeight * 0.45; if (y > 120) window.scrollTo({ top: y, behavior: "instant" }); } };
    requestAnimationFrame(() => requestAnimationFrame(focus));
    view.addEventListener("click", (e) => {
      if (e.target.closest("[data-units]")) return unitsSheet(p, view);
      if (e.target.closest("[data-revise]")) return startRevision(due);
      const b = e.target.closest("[data-node]"); if (b) nodeSheet(p, nodes, nodes.find((n) => n.id === b.dataset.node), b);
    });
  }
  function nodeSheet(p, nodes, n, anchor) {
    const u = p.units[n.ui], k = NODE[n.kind], title = nodeTitle(n, p), m = n.formula ? F.progress(n.formula) : null, block = n.state === "locked" ? F.blocker(nodes, n) : null;
    const resume = Q().active?.node === n.id && Q().active.i > 0;
    const skip = n.state === "locked" && n.kind !== "reward" ? [...new Set(nodes.slice(0, nodes.indexOf(n)).filter((x) => !x.optional && !F.nodeDone(x.id)).flatMap((x) => (x.formula ? [x.formula] : x.formulas || [])))] : [];
    let body = `<div class="fq-ns"><div class="fq-ns-top"><span class="fq-ns-ic is-${n.state}">${icon(n.state === "locked" ? "lock" : k.icon)}</span><p>${n.formula ? `${k.label}. ` : ""}${k.about}</p></div>`;
    if (n.state === "locked") body += `<p class="fq-ns-lock"><b>Finish “${esc(block ? `${block.formula ? `${NODE[block.kind].label}: ` : ""}${nodeTitle(block, p)}` : "the step before")}” first.</b> ${n.kind === "reward" ? "The reward opens once you pass the mastery challenge." : "Each step uses what came before it."}</p>${skip.length ? `<p>Know these already? A placement challenge has ${R.plural(Math.min(skip.length * 5, Math.max(12, skip.length)), "question")} on ${R.plural(skip.length, "formula")}. Score 80% to skip ahead.</p>` : ""}`;
    else if (n.kind === "reward") body += n.state === "done" ? "<p>You've collected this one.</p>" : `<p class="fq-ns-gain">${icon("gem")}15 gems and 25 XP</p>`;
    else if (n.rec?.at) body += `<p class="fq-ns-best">Best score <b>${n.rec.best}%</b>${n.rec.stars ? `<i class="fq-stars" aria-label="${R.plural(n.rec.stars, "star")} of 3">${icon("star").repeat(n.rec.stars)}</i>` : ""}</p>`;
    else if (n.state === "placed") body += "<p>You skipped this with a placement challenge. You can still do it for XP and mastery.</p>";
    if (m && n.state !== "locked" && m.tries) body += `<div class="fq-ns-m">${pill(m)}<span>${m.pct}% to mastery</span></div>${ui.progress(m.pct, { size: "thin", label: "Progress to mastery" })}`;
    body += `<div class="fq-ns-act">${n.state === "locked" ? (skip.length ? ui.btn("Take the placement challenge", { attrs: "data-place", size: "lg" }) : "") : n.kind === "reward" && n.state === "done" ? "" : ui.btn(resume ? "Continue" : n.rec?.at ? "Practise again" : k.verb, { attrs: "data-go", size: "lg", iconRight: n.kind === "reward" ? undefined : "arrow-right" })}${n.formula && F.progress(n.formula).state !== "new" ? `<a class="btn btn-ghost" href="${href(`formula/${n.formula}`)}" data-close><span>Formula page</span></a>` : ""}</div></div>`;
    R.sheet({ title: esc(title), body, cls: "fq-sheet", onOpen(d, close) {
      d.querySelector("[data-place]")?.addEventListener("click", () => { close(); startPlacement(p, nodes, n); });
      d.querySelector("[data-go]")?.addEventListener("click", () => { close(); if (n.kind !== "reward") return startNode(p, n); if (F.claim(u.id, anchor)) { R.burst(anchor, { count: 26, spread: 120 }); R.toast(`${u.title} complete: +15 gems, +25 XP`, { icon: "gem", tone: "toast-reward" }); setTimeout(() => R.refresh(), 900); } });
    } });
  }
  function unitsSheet(p, view) {
    R.sheet({ title: `${esc(p.section)} units`, cls: "fq-sheet", body: `<div class="fq-us">${p.units.map((u, i) => { const g = unitState(u); return `<section><button type="button" class="fq-us-h" data-jump="${i}"><span><b>${esc(u.title)}</b><small>${esc(u.goal)}</small></span><em>${g.pct}%</em></button><ul>${u.formulas.map((id) => `<li><a href="${href(`formula/${id}`)}" data-close><span>${esc(S(id).name)}</span>${pill(F.progress(id))}</a></li>`).join("")}</ul></section>`; }).join("")}
      <section><h3>Other paths</h3><ul>${F.paths().filter((x) => x.id !== p.id).map((x) => `<li><a href="${href(`path/${x.id}`)}" data-close><span>${esc(x.section)}</span><small>${esc(x.subjectTitle)}</small></a></li>`).join("")}</ul></section></div>`,
      onOpen(d, close) { d.addEventListener("click", (e) => { const b = e.target.closest("[data-jump]"); if (!b) return; close(); setTimeout(() => { const el = view.querySelector(`[data-unit="${b.dataset.jump}"]`); el && window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - 70, behavior: R.reducedMotion() ? "auto" : "smooth" }); }, 260); }); } });
  }

  /* ---------------- Challenge player ---------------- */
  let live = null;
  F.leave = (ctx) => { if (live && !(ctx.page === "formulas" && ctx.sub[0] === "session")) { live.saveDraft(); if (Q().active && Q().active.i > 0 && !live.finished) R.toast("Saved. You can continue any time.", { icon: "check" }); } return true; };
  function session(view) {
    const a = Q().active;
    if (!a) { view.innerHTML = ui.empty({ icon: "sigma", title: "No challenge in progress", body: "Pick a step on a path, or revise what's due.", action: ui.link("Formula Quest", "formulas") }); return; }
    const ids = [...new Set(a.steps.map((s) => s.f))];
    if (ids.some((id) => !S(id))) { Q().active = null; R.save(); return R.go("formulas"); }
    view.innerHTML = '<div class="fq-wait" role="status"><span class="sr-only">Loading your challenge</span><i></i><i></i><i></i></div>';
    let off = null, dead = false;
    Promise.all([...new Set(ids.map((id) => S(id).path))].map(F.bundle)).then((maps) => { if (dead) return; const m = new Map(maps.flatMap((x) => [...x])); off = play(view, a, m); }).catch((e) => { console.error("Formula Quest: challenge failed to open", e); if (!dead) view.innerHTML = ui.empty({ icon: "info", title: "This challenge couldn't load", body: "Check your connection. Your progress is saved.", action: ui.link("Formula Quest", "formulas") }); });
    return () => { dead = true; off?.(); live = null; };
  }
  function play(view, a, formulas) {
    const strict = a.kind === "mastery" || a.kind === "placement", timed = a.kind === "timed";
    let q = null, val = null, ed = null, sim = null, checked = null, timer = 0, blankTries = 0;
    R.setFocusMode(true);
    view.innerHTML = `<div class="fqs ${timed ? "is-timed" : ""}">
      <header class="fqs-bar"><button type="button" class="icon-btn" data-exit aria-label="Save and leave">${icon("x")}</button><div class="fqs-prog" role="progressbar" aria-label="Challenge progress" aria-valuemin="0" aria-valuemax="100"><i></i></div><span class="fqs-count" data-count></span></header>
      <div class="fqs-body" data-body tabindex="-1"></div>
      <footer class="fqs-foot" data-foot></footer></div>`;
    const body = view.querySelector("[data-body]"), foot = view.querySelector("[data-foot]"), prog = view.querySelector(".fqs-prog");
    const step = () => a.steps[a.i];
    const bar = () => { const p = Math.round((a.i / a.steps.length) * 100); prog.setAttribute("aria-valuenow", p); prog.firstElementChild.style.width = `${Math.max(3, p)}%`; if (!timed) view.querySelector("[data-count]").textContent = `${Math.min(a.i + 1, a.steps.length)}/${a.steps.length}`; };
    const saveDraft = () => { if (Q().active !== a) return; a.draft = checked ? null : ed ? { ed: ed.save() } : val != null ? { val } : null; R.save(); };
    live = { saveDraft, finished: false };
    const actions = (html) => { foot.innerHTML = `<div class="fqs-act">${html}</div>`; };
    const cont = (label = "Continue") => ui.btn(label, { size: "lg", attrs: "data-next", cls: "fqs-main" });

    function show(first = false) {
      sim?.stop(); sim = null; ed = null; q = null; val = null; checked = null; blankTries = 0;
      foot.className = "fqs-foot"; bar();
      const s = step();
      if (!s) return results();
      const f = formulas.get(s.f);
      if (s.t === "discover") discover(f); else if (s.t === "understand") understand(f); else if (s.t === "sim") simulate(f); else question(s, first);
      body.scrollTop = 0; window.scrollTo(0, 0);
      R.animate(body.firstElementChild, [{ opacity: 0, transform: "translateX(18px)" }, { opacity: 1, transform: "none" }], { duration: 240 });
      if (!first) body.focus({ preventScroll: true });
    }
    /* Stage 1: what it is and why it matters */
    function discover(f) {
      body.innerHTML = `<article class="fqs-card"><p class="eyebrow">New formula</p><h1>${esc(f.name)}</h1>${big(f.tex)}<p class="fqs-lead">${t(f.what)}</p><p>${t(f.why)}</p><h2>Where you'll meet it</h2><ul class="fqs-where">${f.where.map((w) => `<li>${t(w)}</li>`).join("")}</ul></article>`;
      actions(cont());
    }
    /* Stage 2: take it apart, one symbol at a time */
    function understand(f) {
      const seen = new Set();
      body.innerHTML = `<article class="fqs-card"><p class="eyebrow">Take it apart</p><h1>What does each symbol mean?</h1>${big(f.tex)}<p>Tap a symbol to see what it stands for.</p>
        <div class="fqs-vars" role="group" aria-label="Symbols">${f.vars.map((v, i) => `<button type="button" class="fqs-var" data-var="${i}" aria-pressed="false" aria-label="${esc(v.name)}">${R.formulaSymbol(v.tex)}</button>`).join("")}</div>
        <div class="fqs-about" aria-live="polite" data-about></div><details class="fqs-more"><summary>When does it apply?</summary><ul>${f.assume.map((x) => `<li>${t(x)}</li>`).join("")}</ul></details></article>`;
      const pick = (i) => { const v = f.vars[i]; seen.add(i); body.querySelectorAll("[data-var]").forEach((b, k) => { b.setAttribute("aria-pressed", String(k === i)); b.classList.toggle("is-seen", seen.has(k)); }); body.querySelector("[data-about]").innerHTML = `<b>${esc(Z.cap(v.name))}</b>${v.unit ? `<span class="fqs-unit">${esc(v.unit)}</span>` : ""}<p>${t(v.about)}</p>`; };
      pick(0); body.onclick = (e) => { const b = e.target.closest("[data-var]"); if (b) pick(+b.dataset.var); };
      actions(cont());
    }
    /* Stage 3: change it and watch */
    function simulate(f) {
      const need = a.kind === "sim";
      body.innerHTML = `<article class="fqs-card"><p class="eyebrow">See it work</p><h1>${need ? esc(f.name) : "Change the values"}</h1><div data-sim></div></article>`;
      actions(cont(need ? "Skip" : "Continue"));
      sim = R.formulaSim(body.querySelector("[data-sim]"), f, { onTask(i, all, el) { if (el) R.burst(el, { count: 8, spread: 40 }); s.done = true; if (all) { foot.querySelector("[data-next] span").textContent = "Continue"; a.sims = (a.sims || 0) + 1; } R.save(); } });
      const s = step();
    }
    function question(s, first) {
      q = Z.build(s, formulas); a.hint = first ? a.hint : false;
      const draft = first ? a.draft : null; a.draft = null;
      const tag = s.retry ? "Try one like the one you missed" : { recall: "Recall", variables: "Symbols", units: "Units", rearrange: "Rearrange", apply: "Apply" }[q.skill];
      body.innerHTML = `<article class="fqs-card q-${q.kind}"><p class="eyebrow">${tag}</p><h1 class="fqs-q">${t(q.prompt)}</h1>${q.show ? `<div class="${q.showBad ? "is-bad" : ""}">${big(q.show)}</div>` : ""}<div data-peek></div><div data-input></div><div data-hintbox></div></article>`;
      const input = body.querySelector("[data-input]");
      body.onclick = null;
      if (q.peek && !draft) return peek();
      drawInput(input, draft);
      if (a.hint) showHint(true);
      footer();
    }
    function peek() {
      const box = body.querySelector("[data-peek]");
      box.innerHTML = big(q.peek);
      actions(ui.btn("Hide it and build", { size: "lg", attrs: "data-hide", cls: "fqs-main" }));
      foot.querySelector("[data-hide]").onclick = () => { box.innerHTML = ""; body.querySelector(".fqs-q").textContent = "Now build it from memory."; drawInput(body.querySelector("[data-input]"), null); footer(); };
    }
    function drawInput(input, draft) {
      if (q.kind === "options") {
        input.innerHTML = `<div class="fqs-opts ${q.compact ? "is-compact" : ""} ${q.long ? "is-long" : ""}" role="radiogroup" aria-label="Answers">${q.options.map((o, i) => `<button type="button" role="radio" aria-checked="false" class="fqs-opt" data-opt="${i}" tabindex="${i ? -1 : 0}">${t(o.html)}</button>`).join("")}</div>`;
        const btns = [...input.querySelectorAll("[data-opt]")];
        const pick = (i) => { if (checked) return; val = i; btns.forEach((b, k) => { b.setAttribute("aria-checked", String(k === i)); b.tabIndex = k === i ? 0 : -1; }); if (timed) return check(); footer(); };
        btns.forEach((b, i) => b.addEventListener("click", () => pick(i)));
        input.addEventListener("keydown", (e) => { const d = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key]; if (!d || checked) return; e.preventDefault(); const n = (btns.indexOf(document.activeElement) + d + btns.length) % btns.length; btns[n].focus(); if (!timed) pick(n); });
        if (draft?.val != null) pick(draft.val);
      } else if (q.kind === "match") {
        val = draft?.val || {}; let sel = null;
        const paint = () => {
          input.innerHTML = `<div class="fqs-match"><ul aria-label="Items">${q.left.map((l) => `<li><button type="button" class="fqs-m ${sel === l.id ? "is-sel" : ""} ${val[l.id] ? "is-set" : ""}" data-l="${esc(l.id)}" aria-pressed="${sel === l.id}"><span>${t(l.html)}</span>${val[l.id] ? `<em>${t(q.right.find((r) => r.id === val[l.id]).html)}</em>` : `<em class="is-gap">${sel === l.id ? "Choose below" : "?"}</em>`}</button></li>`).join("")}</ul>
            <div class="fqs-bank" role="group" aria-label="Choices">${q.right.map((r) => `<button type="button" class="fqs-chip" data-r="${esc(r.id)}" ${Object.values(val).includes(r.id) ? "disabled" : ""}>${t(r.html)}</button>`).join("")}</div></div>`;
        };
        const nextGap = () => q.left.find((l) => !val[l.id])?.id || null;
        sel = nextGap(); paint();
        input.onclick = (e) => {
          if (checked) return;
          const l = e.target.closest("[data-l]"), r = e.target.closest("[data-r]");
          if (l) { sel = l.dataset.l; delete val[sel]; } else if (r && sel) { val[sel] = r.dataset.r; sel = nextGap(); } else return;
          const key = r ? null : l?.dataset.l; paint(); footer();
          (key ? input.querySelector(`[data-l="${CSS.escape(key)}"]`) : input.querySelector(".fqs-chip:not(:disabled)") || foot.querySelector("[data-check]"))?.focus({ preventScroll: true });
        };
      } else if (q.kind === "order") {
        val = draft?.val || [];
        const paint = () => { input.innerHTML = `<ol class="fqs-steps"><li class="is-fixed"><span>1</span><p>${t(q.first)}</p></li>${q.order.map((_, i) => `<li class="${val[i] ? "" : "is-gap"}"><span>${i + 2}</span>${val[i] ? `<button type="button" data-un="${i}" aria-label="Remove step ${i + 2}"><p>${t(q.items.find((x) => x.id === val[i]).html)}</p>${icon("x")}</button>` : "<p>Choose the next step</p>"}</li>`).join("")}</ol><div class="fqs-bank is-steps" role="group" aria-label="Steps to place">${q.items.filter((x) => !val.includes(x.id)).map((x) => `<button type="button" class="fqs-chip" data-add="${x.id}">${t(x.html)}</button>`).join("")}</div>`; };
        paint();
        input.onclick = (e) => { if (checked) return; const add = e.target.closest("[data-add]"), un = e.target.closest("[data-un]"); if (add) val = [...val, add.dataset.add]; else if (un) val = val.slice(0, +un.dataset.un); else return; paint(); footer(); (input.querySelector("[data-add]") || foot.querySelector("[data-check]"))?.focus({ preventScroll: true }); };
      } else if (q.kind === "number") {
        input.innerHTML = `<div class="fqs-num"><label for="fqNum">${tex(q.sym)}<span aria-hidden="true">=</span></label><input id="fqNum" type="text" inputmode="text" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="done" aria-describedby="fqNumH" placeholder="Your answer" value="${esc(draft?.val || "")}">${q.unit ? `<span class="fqs-num-u">${esc(q.unit)}</span>` : ""}</div>
          <div class="fqs-numkeys">${[["×10ⁿ", " x 10^"], ["−", "-"], ["/", "/"]].map(([l, v]) => `<button type="button" class="fe-key" data-ins="${esc(v)}" aria-label="${l === "−" ? "minus" : l === "/" ? "divide" : "times ten to the power"}">${l}</button>`).join("")}</div><p class="fqs-tip" id="fqNumH">Decimals and answers rounded to 3 figures are fine.${q.unit ? " You can type a different unit too." : ""}</p>`;
        const el = input.querySelector("input"); val = el.value;
        el.addEventListener("input", () => { val = el.value; footer(); });
        el.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); e.stopPropagation(); check(); } });
        input.querySelectorAll("[data-ins]").forEach((b) => b.addEventListener("click", () => { const at = el.selectionStart ?? el.value.length; el.setRangeText(b.dataset.ins, at, el.selectionEnd ?? at, "end"); el.focus(); val = el.value; footer(); }));
        if (window.matchMedia("(pointer: fine)").matches) el.focus({ preventScroll: true });
      } else {
        if (!Q().intro?.builder) { input.innerHTML = `<p class="fqs-coach">${icon("bulb")}<span>Tap tiles to build. For a fraction, tap the top part first, then the fraction tile. Tap inside your formula to move.</span></p><div data-ed></div>`; (Q().intro ||= {}).builder = true; }
        else input.innerHTML = "<div data-ed></div>";
        ed = R.formulaEditor(input.querySelector("[data-ed]"), { lhs: q.lhs, keys: q.keys, value: draft?.ed, onChange: () => { if (!checked) footer(); }, onEnter: () => check() });
        if (window.matchMedia("(pointer: fine)").matches) ed.focus();
      }
    }
    const ready = () => (q.kind === "options" ? val != null : q.kind === "match" ? q.left.every((l) => val?.[l.id]) : q.kind === "order" ? val.length === q.order.length : q.kind === "number" ? !!String(val || "").trim() : ed && !ed.empty());
    function footer() {
      if (checked || !q || timed) return;
      const cur = foot.querySelector("[data-check]");
      if (cur) { cur.disabled = !ready(); return; }
      actions(`${strict ? "" : `<button type="button" class="btn btn-ghost btn-lg" data-hint ${a.hint ? "disabled" : ""}>${icon("bulb")}<span>Hint</span></button>`}<button type="button" class="btn btn-primary btn-lg fqs-main" data-check ${ready() ? "" : "disabled"}><span>Check</span></button>`);
    }
    function showHint(quiet) { a.hint = true; body.querySelector("[data-hintbox]").innerHTML = `<p class="fqs-hint" role="status">${icon("bulb")}<span>${t(q.hint)}</span></p>`; const b = foot.querySelector("[data-hint]"); if (b) b.disabled = true; if (!quiet) R.save(); }

    function check() {
      if (checked || !ready()) return;
      const v = ed ? ed.text() : q.kind === "number" ? val : val, g = Z.grade(q, v), s = step();
      if (g.ok === null) { body.querySelector("[data-hintbox]").innerHTML = `<p class="fqs-hint is-err" role="alert">${icon("info")}<span>${t(g.why)}</span></p>`; return; }
      // Introductions always count as helped: the formula has only just been shown.
      const assisted = a.hint || a.kind === "learn", retry = !!s.retry;
      checked = g;
      a.answers.push({ formula: s.f, skill: q.skill, correct: g.ok, assisted, retry });
      const res = F.answer({ f: q.f, skill: q.skill, item: q.item, correct: g.ok, assisted, retry, built: q.kind === "build" && q.skill === "recall", session: a.id }, false); // the feedback panel shows the XP
      a.xp = (a.xp || 0) + res.xp;
      if (!g.ok && !timed && !strict && a.retries < 3 && !retry) { const f = formulas.get(s.f); a.steps.push({ t: "q", ...Z.similar(s, f, newSeed()), retry: true }); a.retries++; }
      a.i++; a.hint = false; a.draft = null; R.save(); // counted now, so leaving here can't lose or repeat it
      paintAnswer(g);
      if (timed) { setTimeout(() => { if (view.isConnected && checked === g) show(); }, g.ok ? 380 : 1100); return; }
      feedback(g, assisted, res);
    }
    function paintAnswer(g) {
      body.querySelectorAll("[data-opt]").forEach((b, i) => { b.disabled = true; if (q.options[i].ok) b.classList.add("is-right"); else if (i === val) b.classList.add("is-wrong"); });
      body.querySelectorAll(".fqs-m").forEach((b) => { b.classList.add(g.bad?.includes(b.dataset.l) ? "is-wrong" : "is-right"); b.disabled = true; });
      body.querySelectorAll(".fqs-steps li:not(.is-fixed)").forEach((li, i) => { li.classList.add(val[i] === q.order[i] ? "is-right" : "is-wrong"); li.querySelector("button")?.setAttribute("disabled", ""); });
      const n = body.querySelector("#fqNum"); if (n) { n.readOnly = true; n.classList.add(g.ok ? "is-right" : "is-wrong"); body.querySelector(".fqs-numkeys").hidden = true; }
      ed?.lock(true, g.ok ? "good" : "bad");
      const card = body.querySelector(".fqs-card");
      if (g.ok) R.animate(card, [{ transform: "scale(1)" }, { transform: "scale(1.012)" }, { transform: "none" }], { duration: 260 });
    }
    function feedback(g, assisted, res) {
      foot.className = `fqs-foot is-${g.ok ? "good" : "bad"}`;
      const s = q.spec, listed = q.steps?.length ? `<ol class="fqs-work">${q.steps.map((x) => `<li>${t(x)}</li>`).join("")}</ol>` : `<p>${t(q.explain)}</p>`;
      const next = a.steps[a.i];
      const head = g.ok ? (assisted && a.kind !== "learn" ? "Right, with a hint" : ["Correct", "That's it", "Exactly right"][a.answers.length % 3]) : "Not quite";
      foot.innerHTML = `<div class="fqs-fb" role="status"><h2>${icon(g.ok ? "check-circle" : "bulb")}<span>${head}</span>${res.xp ? `<em>+${res.items[0].xp} XP</em>` : ""}</h2>
        ${g.ok ? (q.kind === "options" && q.long ? `<p>${t(q.explain)}</p>` : "") : `<p>${t(g.why || "")}</p>${q.answerTex ? `<div class="fqs-ans"><small>Correct answer</small>${tex(q.answerTex)}</div>` : ""}${q.kind === "match" || q.kind === "order" || q.steps || q.type === "build" ? `<details class="fqs-more" ${q.kind === "number" || q.type === "derive" ? "open" : ""}><summary>How to get there</summary>${listed}</details>` : q.explain !== g.why ? `<p>${t(q.explain)}</p>` : ""}${a.steps.some((x, i) => i >= a.i && x.retry) && !s.retry && !strict ? `<p class="fqs-note">${icon("refresh")}You'll get a similar one before the end.</p>` : ""}`}
        </div><div class="fqs-act">${g.ok ? "" : `<button type="button" class="btn btn-ghost btn-lg" data-ref>${icon("book")}<span>See the formula</span></button>`}${cont(next ? "Continue" : "See results")}</div>`;
      R.animate(foot.firstElementChild, [{ opacity: 0, transform: "translateY(10px)" }, { opacity: 1, transform: "none" }], { duration: 220 });
      foot.querySelector("[data-next]").focus({ preventScroll: true });
      requestAnimationFrame(() => { const h = foot.offsetHeight; body.style.paddingBottom = `${h + 16}px`; });
    }
    function reference() {
      const f = q ? q.f : formulas.get(step()?.f);
      R.sheet({ title: esc(f.name), cls: "fq-sheet", body: `<div class="fq-ref">${big(f.tex)}<p>${t(f.what)}</p><dl>${f.vars.map((v) => `<div><dt>${tex(v.tex)}</dt><dd>${esc(Z.cap(v.name))}${v.unit ? ` <small>${esc(v.unit)}</small>` : ""}</dd></div>`).join("")}</dl></div>` });
    }

    /* ---------- Results ---------- */
    function results() {
      clearInterval(timer);
      const main = a.answers.filter((x) => !x.retry), score = main.filter((x) => x.correct).length, total = main.length, clean = main.every((x) => x.correct && !x.assisted);
      const ratio = total ? score / total : 1, passed = a.kind === "learn" || a.kind === "sim" ? true : strict ? ratio >= X.PASS : timed ? score >= 6 : a.kind === "revise" || a.kind === "focus" || a.kind === "daily" ? true : ratio >= 0.6;
      const simDone = a.kind !== "sim" || a.steps.some((s) => s.done);
      live.finished = true;
      const out = F.finish(a, { score, total, answers: a.answers, clean, passed: passed && simDone }), xp = (a.xp || 0) + out.result.xp;
      const p = F.path(a.path), ids = [...new Set(a.steps.map((s) => s.f))], moved = ids.map((id) => ({ id, from: a.before[id], m: F.progress(id) }));
      const gained = moved.filter((x) => F.STATES[x.m.state] && x.m.state !== x.from);
      const { nodes, current } = F.pathNodes(p), onPath = !!a.node || a.kind === "placement", nextN = onPath && passed ? current : null;
      const title = !passed ? (a.kind === "mastery" ? "Not mastered yet" : a.kind === "placement" ? "Not quite ready to skip" : timed ? "Good practice" : "Nearly there") : { learn: "First look done", recall: "Recalled", apply: "Problem solved", sim: simDone ? "Experiment done" : "Demonstration closed", mastery: "Mastery challenge passed", placement: "You can skip ahead", revise: "Revision done", daily: "Daily challenge done", timed: "Quick fire passed" }[a.kind] || "Challenge complete";
      const lead = !passed ? (a.kind === "mastery" ? `You got ${score} of ${total}. The pass mark is ${Math.ceil(total * X.PASS)}. Practise the formulas below, then try again.` : a.kind === "placement" ? `You got ${score} of ${total}. Work through the steps you missed: they'll be quick.` : timed ? `You got ${score} right. Six right answers complete this step.` : `You got ${score} of ${total}. Get 60% to open the next step.`)
        : a.kind === "learn" ? "Next, rebuild it without looking. That's what makes it stick." : a.kind === "sim" ? (simDone ? "You found the settings yourself." : "Reach a target next time to complete this step.") : total ? `${score} of ${total} right first time.` : "";
      const sched = a.kind === "learn" || a.kind === "sim" ? "" : (() => { const s = ids.map((id) => ({ id, c: R.state.cards[F.cardKey(id)] })).filter((x) => x.c?.due).sort((x, y) => x.c.due.localeCompare(y.c.due))[0]; return s ? `${ids.length > 1 ? S(s.id).name : "This formula"} comes back for revision ${Date.parse(s.c.due) - Date.now() < 36e5 ? "in a few minutes" : R.inDays(s.c.due)}.` : ""; })();
      const explain = !Q().intro?.mastery && a.kind !== "learn" && a.kind !== "sim"; if (explain) { (Q().intro ||= {}).mastery = true; R.save(); }
      prog.firstElementChild.style.width = "100%"; view.querySelector("[data-count]").textContent = "";
      body.style.paddingBottom = ""; body.onclick = null;
      body.innerHTML = `<article class="fqs-card fqs-end ${passed ? "is-pass" : ""}">
        <div class="fqs-badge">${icon(passed ? (a.kind === "mastery" ? "award" : "check") : "refresh")}</div><h1>${title}</h1><p class="fqs-lead">${lead}</p>
        <ul class="fqs-got">${total && a.kind !== "learn" ? `<li><b>${score}/${total}</b><span>right first time</span></li>` : ""}<li><b>+${xp}</b><span>XP earned</span></li>${passed && a.node && a.kind !== "learn" && a.kind !== "sim" ? `<li><b class="fq-stars" aria-label="${R.plural(out.stars, "star")} of 3">${icon("star").repeat(out.stars)}</b><span>${out.stars === 3 ? "perfect" : out.stars === 2 ? "strong" : "complete"}</span></li>` : ""}</ul>
        ${out.records.length ? `<p class="fqs-rec">${icon("trophy")}New personal best: ${esc(out.records[0])}</p>` : ""}
        ${gained.length ? `<h2>What changed</h2><ul class="fqs-moved">${gained.map((x) => `<li><span>${esc(S(x.id).name)}</span>${pill(x.m)}</li>`).join("")}</ul>` : ""}
        ${!passed && ids.length > 1 ? `<h2>Practise these</h2><ul class="fqs-moved">${[...new Set(main.filter((x) => !x.correct).map((x) => x.formula))].slice(0, 5).map((id) => `<li><a href="${href(`formula/${id}`)}">${esc(S(id).name)}</a></li>`).join("")}</ul>` : ""}
        ${sched ? `<p class="fqs-sched">${icon("clock")}<span>${esc(sched)}</span></p>` : ""}
        ${explain ? `<div class="fqs-explain"><b>How mastery works</b><p>Finishing a step isn't mastery. A formula is mastered when you've shown every skill twice without hints and recalled it again on a later day. If you start to forget it, it comes back for revision.</p></div>` : ""}</article>`;
      foot.className = "fqs-foot";
      const cta = nextN ? ui.btn(nextN.formula === a.formula && nextN.formula ? NODE[nextN.kind].label : `Next: ${esc(nodeTitle(nextN, p))}`, { size: "lg", attrs: "data-nextnode", cls: "fqs-main", iconRight: "arrow-right" }) : !passed ? ui.btn("Try again", { size: "lg", attrs: "data-again", cls: "fqs-main" }) : ui.link("Done", onPath ? `formulas/path/${p.id}` : a.kind === "focus" ? `formulas/formula/${a.formula}` : a.kind === "revise" ? "formulas/revision" : "formulas", { size: "lg", cls: "fqs-main" });
      actions(`${onPath && (nextN || !passed) ? ui.link("Path", `formulas/path/${p.id}`, { tone: "ghost", size: "lg" }) : ""}${cta}`);
      R.setFocusMode(false); document.body.classList.add("fq-end-on"); R.$("#shell")?.classList.add("is-focus");
      body.focus({ preventScroll: true });
      if (passed && total) R.burst(body.querySelector(".fqs-badge"), { count: out.first ? 22 : 12, spread: 90 });
      foot.onclick = (e) => {
        if (e.target.closest("[data-nextnode]")) return startNode(p, nextN);
        if (e.target.closest("[data-again]")) { const n = nodes.find((x) => x.id === a.node); if (n) return startNode(p, n); return start({ kind: a.kind, formulas: ids, path: a.path, unit: a.unit, places: a.places, title: a.title }); }
      };
    }

    /* ---------- Wiring ---------- */
    view.addEventListener("click", (e) => {
      if (e.target.closest("[data-exit]")) return R.go(a.node || a.kind === "placement" ? `formulas/path/${a.path}` : "formulas");
      if (live?.finished) return;
      if (e.target.closest("[data-check]")) return check();
      if (e.target.closest("[data-hint]")) return showHint();
      if (e.target.closest("[data-ref]")) return reference();
      if (e.target.closest("[data-next]")) { if (!checked) { a.i++; R.save(); } body.style.paddingBottom = ""; return show(); }
    });
    const onKey = (e) => {
      if (live?.finished || document.querySelector("dialog[open]") || timed) return;
      if (e.key === "Enter" && !e.target.closest("button, a, summary, input")) { e.preventDefault(); if (checked) foot.querySelector("[data-next]")?.click(); else check(); }
      else if (/^[1-4]$/.test(e.key) && q?.kind === "options" && !checked && !e.target.closest("input")) body.querySelector(`[data-opt="${e.key - 1}"]`)?.click();
    };
    document.addEventListener("keydown", onKey);
    if (timed) {
      a.endsAt ||= Date.now() + 90e3; R.save();
      const tick = () => { const left = Math.max(0, Math.ceil((a.endsAt - Date.now()) / 1000)), el = view.querySelector("[data-count]"); if (!el) return clearInterval(timer); el.textContent = `${left}s`; el.classList.toggle("is-low", left <= 10); if (!left && !live?.finished) { clearInterval(timer); checked = null; results(); } };
      timer = setInterval(tick, 500); tick();
      if (live.finished) return () => { clearInterval(timer); document.removeEventListener("keydown", onKey); document.body.classList.remove("fq-end-on"); R.setFocusMode(false); };
    }
    show(true);
    return () => { clearInterval(timer); sim?.stop(); document.removeEventListener("keydown", onKey); document.body.classList.remove("fq-end-on"); R.setFocusMode(false); };
  }

  /* ---------------- Formula page ---------------- */
  function formulaPage(view, id) {
    const s = S(id);
    if (!s) { view.innerHTML = ui.empty({ icon: "sigma", title: "This formula isn't available", action: ui.link("Formula Quest", "formulas") }); return; }
    let sim = null, dead = false;
    F.bundle(s.path).then((b) => { if (dead) return; const f = b.get(id), p = F.path(s.path); draw(f, p); }).catch(() => { if (!dead) view.innerHTML = ui.empty({ icon: "info", title: "This formula couldn't load", body: "Check your connection and try again.", action: ui.link("Formula Quest", "formulas") }); });
    function draw(f, p) {
      const m = F.progress(id), rec = F.recall(id), c = R.state.cards[F.cardKey(id)], ret = R.retention(F.cardKey(id)), lesson = f.topic && R.library.topicSummary(f.topic);
      const solved = Object.entries(f.solve || {}).filter(([k]) => k !== f.target || f.lhs !== f.target);
      const maps = R.library.index()?.pastqConcepts || {}, pq = f.topic ? Object.entries(maps).find(([, v]) => v.topic === f.topic) : null;
      view.innerHTML = `<div class="fq fq-detail"><div class="fq-top">${back(`path/${p.id}`, `${p.section} path`)}</div>${draftNote()}
        <header class="fq-hero tone-${p.tone}"><p class="eyebrow">${esc(p.subjectTitle)} · ${esc(p.units.find((u) => u.formulas.includes(id)).title)}</p><h1>${esc(f.name)}</h1>${big(f.tex)}<p>${t(f.what)}</p>
          <div class="fq-hero-act">${m.state === "new" ? ui.link("Learn it on the path", `formulas/path/${p.id}`, { icon: "play" }) : ui.btn("Practise it", { icon: "zap", attrs: "data-practise" })}
            <button type="button" class="btn btn-ghost" data-vault ${F.inVault(id) ? "disabled" : ""}>${icon("archive")}<span>${F.inVault(id) ? "In your vault" : "Save to vault"}</span></button>
            <button type="button" class="btn btn-ghost" data-card ${F.inCards(id) ? "disabled" : ""}>${icon("cards")}<span>${F.inCards(id) ? "Flashcard made" : "Make a flashcard"}</span></button>
            <button type="button" class="icon-btn" data-mark aria-pressed="${F.bookmarked(id)}" aria-label="Bookmark">${icon(F.bookmarked(id) ? "bookmark-fill" : "bookmark")}</button></div></header>
        <div class="fq-cols"><div>
          <section class="card"><h2>What each symbol means</h2><dl class="fq-vars">${f.vars.map((v) => `<div><dt>${tex(v.tex)}</dt><dd><b>${esc(Z.cap(v.name))}</b>${v.unit ? `<span>${esc(v.unit)}</span>` : ""}<p>${t(v.about)}</p></dd></div>`).join("")}</dl></section>
          <section class="card"><h2>See it work</h2><div data-sim></div></section>
          ${solved.length ? `<section class="card"><h2>Other forms</h2><ul class="fq-forms">${solved.map(([k, e]) => `<li>${tex(`${f.vars.find((v) => v.s === k).tex} = ${Z.tex(f, e)}`)}</li>`).join("")}</ul></section>` : ""}
          <section class="card"><h2>Worked example</h2><p>${t(f.worked.q)}</p><ol class="fqs-work">${f.worked.steps.map((x) => `<li>${t(x)}</li>`).join("")}</ol><p class="fq-answer">${t(f.worked.answer)}</p></section>
          <section class="card"><h2>When it applies</h2><ul class="fq-bul">${f.assume.map((x) => `<li>${t(x)}</li>`).join("")}</ul></section>
          <section class="card"><h2>Common mistakes</h2><ul class="fq-wrong">${f.wrong.map((w) => `<li><span>${tex(`${Z.lhsTex(f)} = ${Z.tex(f, w.e)}`)}</span><p>${t(w.why)}</p></li>`).join("")}</ul></section></div>
        <aside>
          <section class="card"><h2>Your mastery</h2><div class="fq-mrow">${ui.ring(m.pct, { size: 72, label: `${m.pct}%`, aria: `${m.pct}% to mastery` })}<div>${pill(m)}<p class="muted small">${rec.label}${ret != null && m.tries ? ` · about ${Math.round(ret * 100)}% likely to recall it now` : ""}</p>${c?.due && !R.isDue(F.cardKey(id)) ? `<p class="muted small">Next revision ${R.inDays(c.due)}</p>` : ""}</div></div>
            ${m.needs.length ? `<h3>To move up</h3><ul class="fq-bul">${m.needs.slice(0, 4).map((n) => `<li>${esc(n)}</li>`).join("")}</ul>` : `<p>Every skill shown, on more than one day. Keep it fresh when it falls due.</p>`}</section>
          <section class="card"><h2>Go further</h2><ul class="fq-links">
            <li><a href="${tutor(`Explain the formula for ${f.name.toLowerCase()}, $${f.tex}$, in simple terms. Then give me one question to try.`)}">${icon("sparkles")}Ask the AI Tutor</a></li>
            ${lesson ? `<li><a href="#/app/learn/topic/${f.topic}">${icon("book")}Lesson: ${esc(lesson.title)}</a></li>` : ""}
            ${pq ? `<li><a href="#/app/pastq/course/${encodeURIComponent(pq[0].split(":")[0])}">${icon("cap")}Past questions on this topic</a></li>` : ""}
            ${f.related.map((r) => `<li>${`<a href="${href(`formula/${r}`)}">${icon("sigma")}${esc(S(r).name)}</a>`}</li>`).join("")}</ul>
            <h3>Read more elsewhere</h3><ul class="fq-links">${f.further.map((r) => `<li><a href="${esc(r.url)}" target="_blank" rel="noopener noreferrer">${icon("arrow-up-right")}${esc(r.title)}<span class="sr-only"> (opens a new tab)</span></a></li>`).join("")}</ul></section></aside></div></div>`;
      sim = R.formulaSim(view.querySelector("[data-sim]"), f, { tasks: false });
    }
    view.addEventListener("click", (e) => {
      const b = (x) => e.target.closest(x);
      if (b("[data-practise]")) return startFocus(id);
      if (b("[data-vault]")) { if (F.saveVault(id, b("[data-vault]"))) R.toast("Saved to your Knowledge Vault.", { icon: "archive" }); b("[data-vault]").disabled = true; b("[data-vault]").querySelector("span").textContent = "In your vault"; }
      if (b("[data-card]")) { if (F.saveCard(id)) R.toast("Flashcard added. It shares this formula's revision schedule.", { icon: "cards" }); b("[data-card]").disabled = true; b("[data-card]").querySelector("span").textContent = "Flashcard made"; }
      if (b("[data-mark]")) { const on = F.toggleBookmark(id), el = b("[data-mark]"); el.setAttribute("aria-pressed", on); el.innerHTML = icon(on ? "bookmark-fill" : "bookmark"); }
    });
    return () => { dead = true; sim?.stop(); };
  }

  /* ---------------- Revision ---------------- */
  function revision(view) {
    const ids = Object.keys(F.index().formulas).filter((id) => R.state.cards[F.cardKey(id)]), due = F.due(), miss = F.mistakes(), by = { weak: [], due: [], improving: [], strong: [], mastered: [] };
    ids.forEach((id) => by[F.recall(id).id]?.push(id));
    const GROUP = { weak: ["Needs reinforcement", "You missed these last time."], due: ["Due today", "Recalling them now makes them last longer."], improving: ["Improving", "Still settling in."], strong: ["Strong recall", "Remembered over a week or more."], mastered: ["Mastered", "Every skill shown, on more than one day."] };
    const row = (id) => { const r = R.retention(F.cardKey(id)), c = R.state.cards[F.cardKey(id)]; return `<li><a class="fq-row" href="${href(`formula/${id}`)}"><span class="fq-row-tex">${tex(S(id).tex)}</span><span class="fq-row-t"><b>${esc(S(id).name)}</b><small>${R.isDue(F.cardKey(id)) ? "Due now" : `Due ${R.inDays(c.due)}`} · recall about ${Math.round((r ?? 0) * 100)}%</small></span>${icon("chevron-right")}</a></li>`; };
    view.innerHTML = `<div class="fq fq-rev"><div class="fq-top">${back("", "Formula Quest")}</div>${ui.header({ title: "Formula revision", desc: "Each formula comes back just before you'd forget it." })}${draftNote()}
      ${!ids.length ? ui.empty({ icon: "refresh", title: "Nothing to revise yet", body: "Formulas join this list once you've recalled them for the first time.", action: ui.link("Choose a path", "formulas") }) : `
      <section class="fq-lead is-slim"><div><h2>${due.length ? `${R.plural(due.length, "formula")} due now` : "You're up to date"}</h2><p>${due.length ? `Rebuild ${due.length > 5 ? "the first five" : due.length === 1 ? "it" : "them"} from memory, then use ${due.length === 1 ? "it" : "each one"} once.` : "Come back when a formula falls due, or strengthen one now."}</p>${due.length ? `<div class="fq-lead-act">${ui.btn("Start revision", { size: "lg", iconRight: "arrow-right", attrs: "data-revise" })}</div>` : ""}</div></section>
      ${miss.length ? `<section class="fq-sec"><h2>Mistakes to fix</h2><ul class="fq-list">${miss.slice(0, 6).map((x) => `<li><button type="button" class="fq-row" data-fix="${esc(x.formula)}"><span class="fq-row-tex">${tex(S(x.formula).tex)}</span><span class="fq-row-t"><b>${esc(S(x.formula).name)}</b><small>${F.SKILL[x.skill]} · missed ${R.relTime(x.at)}</small></span>${icon("arrow-right")}</button></li>`).join("")}</ul></section>` : ""}
      ${Object.entries(GROUP).filter(([k]) => by[k].length).map(([k, [h, d]]) => `<section class="fq-sec"><h2>${h}</h2><p class="muted small">${d}</p><ul class="fq-list">${by[k].map(row).join("")}</ul></section>`).join("")}`}</div>`;
    view.addEventListener("click", (e) => { if (e.target.closest("[data-revise]")) return startRevision(due); const b = e.target.closest("[data-fix]"); if (b) startFocus(b.dataset.fix); });
  }

  F.render = (view, ctx) => {
    const [a, b] = ctx.sub;
    return a === "path" ? pathPage(view, b) : a === "session" ? session(view) : a === "formula" ? formulaPage(view, decodeURIComponent(b || "")) : a === "revision" ? revision(view) : home(view);
  };
  F.start = start;
})();
