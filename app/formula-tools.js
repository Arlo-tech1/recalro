/* ==========================================================================
   Formula Quest tools: the Formula Book, formula practice, formula exams and
   progress. Loaded the first time one of them is opened (see app/formulas-ui.js).

     #/app/formulas/book[?q=&subject=]
     #/app/formulas/practice[?mode=&subject=]
     #/app/formulas/exam[/run|/result]
     #/app/formulas/progress

   Questions, marking and recording all come from the same places as the paths, so an
   answer here counts exactly like an answer there. An exam in progress is saved in
   R.state.formulaQuest.exam and continues after a reload.
   ========================================================================== */
(function () {
  "use strict";
  const R = window.R, F = R.formulas, Z = window.RecalroFormulaQuiz, M = window.RecalroFormulaMath, ui = R.ui, esc = R.esc, icon = R.icon, Q = F.state, S = F.summary;
  const { t, tex, big, href, pill, draftNote, back, answerBox, start, newSeed, report, reportBtn } = F.kit;
  const subjects = () => [...new Map(F.paths().map((p) => [p.subject, p.subjectTitle]))];
  const pathsOf = (s) => F.paths().filter((p) => !s || p.subject === s);
  const idsOf = (s) => [...new Set(pathsOf(s).flatMap(F.pathFormulas))];
  const seg = (name, list, on, label) => `<div class="fqt-chips" role="group" aria-label="${esc(label)}">${list.map(([v, l]) => `<button type="button" class="fqt-chip" data-${name}="${esc(v)}" aria-pressed="${v === on}">${esc(l)}</button>`).join("")}</div>`;
  const setSeg = (view, name, v) => view.querySelectorAll(`[data-${name}]`).forEach((b) => b.setAttribute("aria-pressed", String(b.dataset[name] === v)));
  const mapBundles = (ids) => Promise.all([...new Set(ids.map((id) => S(id).path))].map(F.bundle)).then((maps) => new Map(maps.flatMap((m) => [...m])));

  /* ======================= Formula Book ======================= */
  let sheet = null; // expressions for searching, fetched once
  const norm = (s) => M.tidy(s).replace(/\\?[a-z]*rho/g, "rho").replace(/[\s*·×{}\\]/g, "").toLowerCase();
  const GREEK = { ρ: "rho", λ: "lambda", μ: "mu", µ: "mu", θ: "q", ω: "w", Δ: "d", σ: "sigma", η: "eta", α: "alpha", ε: "eps", τ: "tau", φ: "phi", γ: "gamma" };
  const plain = (s) => String(s).replace(/[α-ωΔΦµ]/g, (c) => GREEK[c] || c);
  /* Is this text the same maths as the formula, in any arrangement? */
  const swap = (e, s, x) => (!e || typeof e !== "object" ? e : e.v === s ? x : { ...e, a: swap(e.a, s, x), b: swap(e.b, s, x), neg: swap(e.neg, s, x) });
  const parts = (e) => (!e ? 0 : (e.op || e.fn || e.neg ? 1 : 0) + parts(e.a) + parts(e.b) + parts(e.neg));
  function sameMaths(text, e) {
    const [l, r, more] = plain(String(text).replace(/[α-ωΔΦµ]/g, (c) => e.greek?.[c === "µ" ? "μ" : c] || c)).split("=").map((x) => x.trim());
    if (more !== undefined || !l) return false;
    const read = (x) => { for (const list of [e.syms, e.syms.map((s) => s.toLowerCase())]) try { return M.parse(list === e.syms ? x : x.toLowerCase(), list); } catch { /* not this formula's symbols */ } return null; };
    const a = read(l), b = r ? read(r) : null;
    if (!a || (r && !b)) return false;
    // An equation is this formula if replacing a symbol by the formula makes both sides agree.
    if (r && M.equivalent(a, b)) return false;
    return Object.entries(e.solve).some(([s, x]) => {
      const want = M.parse(x, e.syms);
      if (!r) return (M.varsIn(a).size > 1 || parts(a) > 1) && M.equivalent(a, want);
      const used = new Set([...M.varsIn(a), ...M.varsIn(b)]);
      return used.has(s) && M.equivalent(swap(a, s, want), swap(b, s, want));
    });
  }
  function find(q, ids) {
    const raw = q.trim(); if (!raw) return ids.map((id) => ({ id }));
    const words = raw.toLowerCase().split(/\s+/).filter(Boolean), mathy = /[=+*/^²³½√()]|[a-z]\d/i.test(raw), n = norm(plain(raw));
    return ids.map((id) => {
      const s = S(id), e = sheet?.[id], hay = `${s.name} ${s.cue} ${s.what} ${e?.names || ""}`.toLowerCase();
      let score = 0;
      if (e && (mathy || raw.length < 12) && sameMaths(raw, e)) score = 100;
      else if (e && mathy && n.length > 2 && e.forms.some((f) => norm(f).includes(n))) score = 60;
      else if (words.every((w) => hay.includes(w))) score = s.name.toLowerCase().startsWith(raw.toLowerCase()) ? 50 : words.every((w) => s.name.toLowerCase().includes(w)) ? 40 : 20;
      return { id, score, exact: score === 100 };
    }).filter((x) => x.score).sort((a, b) => b.score - a.score);
  }
  function book(view, ctx) {
    let q = ctx.query.q || "", subj = subjects().some(([s]) => s === ctx.query.subject) ? ctx.query.subject : "", only = ctx.query.saved ? "saved" : "";
    view.innerHTML = `<div class="fq fqt"><div class="fq-top">${back("", "Formula Quest")}</div>${ui.header({ title: "Formula Book", desc: "Look up any formula, whether or not you've studied it." })}${draftNote()}
      <label class="fqt-search"><span class="sr-only">Search formulas</span>${icon("search")}<input type="search" data-q value="${esc(q)}" placeholder="Name or formula, like F = ma" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="search"></label>
      ${seg("subj", [["", "All"], ...subjects(), ["saved", "Bookmarked"]], only || subj, "Show")}
      <p class="fqt-count" role="status" data-count></p><div data-list></div></div>`;
    const list = view.querySelector("[data-list]"), count = view.querySelector("[data-count]");
    const row = (id, note) => { const s = S(id), m = F.progress(id); return `<li><a class="fq-row" href="${href(`formula/${encodeURIComponent(id)}`)}"><span class="fq-row-tex">${tex(s.tex)}</span><span class="fq-row-t"><b>${esc(s.name)}</b>${note ? `<small>${note}</small>` : m.state !== "new" ? pill(m) : `<small>${esc(s.cue.charAt(0).toUpperCase() + s.cue.slice(1))}</small>`}</span>${icon(F.bookmarked(id) ? "bookmark-fill" : "chevron-right")}</a></li>`; };
    function draw() {
      const pool = only ? Object.keys(Q().bookmarks).filter(S) : idsOf(subj);
      if (q.trim()) {
        const hits = find(q, pool);
        count.textContent = hits.length ? `${R.plural(hits.length, "formula")} found` : "";
        list.innerHTML = hits.length ? `<ul class="fq-list">${hits.slice(0, 40).map((h) => row(h.id, h.exact ? "Same formula" : "")).join("")}</ul>` : ui.empty({ icon: "search", title: "No formula matches", body: "Try its name, a word from its meaning, or type it with symbols, like v = u + at.", action: `<a class="btn btn-soft" href="#/app/tutor?new=1&ask=${encodeURIComponent(`Explain this formula: ${q.trim()}`)}">${icon("sparkles")}<span>Ask the AI Tutor</span></a>` });
      } else if (only) {
        count.textContent = pool.length ? R.plural(pool.length, "bookmark") : "";
        list.innerHTML = pool.length ? `<ul class="fq-list">${pool.map((id) => row(id)).join("")}</ul>` : ui.empty({ icon: "bookmark", title: "No bookmarks yet", body: "Open a formula and tap the bookmark to keep it here." });
      } else {
        count.textContent = `${R.plural(pool.length, "formula")}${subj ? "" : ` in ${R.plural(subjects().length, "subject")}`}`;
        // Topics open on demand, so a long book stays quick to draw.
        list.innerHTML = subjects().filter(([s]) => !subj || s === subj).map(([s, title]) => `<section class="fqt-subj"><h2>${esc(title)}</h2>${pathsOf(s).map((p) => `<details class="fqt-topic" data-path="${esc(p.id)}"><summary><b>${esc(p.section)}</b><span>${F.pathFormulas(p).length}</span></summary><div></div></details>`).join("")}</section>`).join("");
      }
    }
    list.addEventListener("toggle", (e) => { const d = e.target; if (!d.open || !d.dataset?.path || d.dataset.done) return; d.dataset.done = "1"; const p = F.path(d.dataset.path); d.querySelector("div").innerHTML = p.units.map((u) => `<h3>${esc(u.title)}</h3><ul class="fq-list">${u.formulas.map((id) => row(id)).join("")}</ul>`).join(""); }, true);
    let timer = 0;
    const input = view.querySelector("[data-q]");
    const keep = () => history.replaceState(null, "", `#/app/formulas/book${q || subj || only ? `?${new URLSearchParams({ ...(q ? { q } : {}), ...(subj ? { subject: subj } : {}), ...(only ? { saved: 1 } : {}) })}` : ""}`);
    input.addEventListener("input", () => { clearTimeout(timer); timer = setTimeout(() => { q = input.value; draw(); keep(); }, 140); });
    view.addEventListener("click", (e) => { const b = e.target.closest("[data-subj]"); if (!b) return; const v = b.dataset.subj; only = v === "saved" ? v : ""; subj = only ? "" : v; setSeg(view, "subj", v); draw(); keep(); });
    draw();
    if (!sheet) fetch(`${F.base()}formulas/book.json`, { cache: "no-cache", credentials: "same-origin" }).then((r) => (r.ok ? r.json() : null)).then((b) => { sheet = b?.formulas || {}; if (view.isConnected && q) draw(); }).catch(() => {});
    return () => clearTimeout(timer);
  }

  /* ======================= Practice ======================= */
  const MODES = [
    ["random", "Surprise me", "zap", "Formulas you've already met, in any order"],
    ["calc", "Calculations", "edit", "Only problems with numbers"],
    ["weak", "Weak formulas", "flag", "The ones you miss most"],
    ["missed", "Missed last time", "refresh", "Fix your latest mistakes"],
    ["due", "Due now", "clock", "Recall them before they fade"],
  ];
  function poolFor(mode, subj) {
    const inSubj = (id) => !subj || S(id).subject === subj, all = idsOf(subj);
    if (mode === "weak") return F.weak().map((w) => w.id).filter(inSubj);
    if (mode === "missed") return [...new Set(F.mistakes().map((x) => x.formula))].filter(inSubj);
    if (mode === "due") return F.due().filter(inSubj);
    const met = all.filter((id) => F.progress(id).tries > 0);
    return met.length >= 3 ? met : all;
  }
  function practice(view, ctx) {
    const cfg = { mode: MODES.some((m) => m[0] === ctx.query.mode) ? ctx.query.mode : "random", subj: subjects().some(([s]) => s === ctx.query.subject) ? ctx.query.subject : "", count: 10 };
    view.innerHTML = `<div class="fq fqt"><div class="fq-top">${back("", "Formula Quest")}</div>${ui.header({ title: "Formula practice", desc: "A quick round, outside the paths. Every answer counts towards mastery." })}${draftNote()}
      <section class="fqt-set"><h2>What to practise</h2><div class="fqt-modes" role="group" aria-label="What to practise" data-modes></div>
      <h2>Subject</h2>${seg("subj", [["", "All"], ...subjects()], cfg.subj, "Subject")}
      <h2>Questions</h2>${seg("n", [["5", "5"], ["10", "10"], ["20", "20"]], "10", "Number of questions")}
      <p class="fqt-count" role="status" data-count></p>${ui.btn("Start practice", { size: "lg", iconRight: "arrow-right", attrs: "data-start" })}</section></div>`;
    const draw = () => {
      view.querySelector("[data-modes]").innerHTML = MODES.map(([id, label, ic, about]) => { const n = poolFor(id, cfg.subj).length; return `<button type="button" class="fq-tile" data-mode="${id}" aria-pressed="${cfg.mode === id}" ${n ? "" : "disabled"}><span class="fq-tile-ic">${icon(ic)}</span><span><b>${label}</b><small>${n ? about : { weak: "No weak formulas found", missed: "No open mistakes", due: "Nothing due right now" }[id] || "None yet"}</small></span></button>`; }).join("");
      const pool = poolFor(cfg.mode, cfg.subj), fresh = ["random", "calc"].includes(cfg.mode) && pool.filter((id) => F.progress(id).tries).length < 3;
      view.querySelector("[data-count]").textContent = !pool.length ? "Nothing to practise here. Choose another option." : fresh ? `You haven't met many of these yet, so questions come from all ${R.plural(pool.length, "formula")}.` : `Questions come from ${R.plural(pool.length, "formula")}.`;
      view.querySelector("[data-start]").disabled = !pool.length;
    };
    draw();
    view.addEventListener("click", (e) => {
      const m = e.target.closest("[data-mode]"), s = e.target.closest("[data-subj]"), n = e.target.closest("[data-n]");
      if (m) { cfg.mode = m.dataset.mode; draw(); view.querySelector(`[data-mode="${cfg.mode}"]`).focus(); } else if (s) { cfg.subj = s.dataset.subj; setSeg(view, "subj", cfg.subj); draw(); } else if (n) { cfg.count = +n.dataset.n; setSeg(view, "n", n.dataset.n); }
      else if (e.target.closest("[data-start]")) {
        const ids = pick(poolFor(cfg.mode, cfg.subj), cfg.count), label = MODES.find((x) => x[0] === cfg.mode)[1];
        start({ kind: cfg.mode === "calc" ? "calcs" : "practice", formulas: ids, limit: cfg.count, title: `Practice: ${label}`, back: "formulas/practice" });
      }
    });
  }
  /* Up to n formulas: keep the order for priority lists, otherwise shuffle. */
  const pick = (ids, n) => [...ids].map((id, i) => [ids.length > n ? Math.random() : i, id]).sort((a, b) => a[0] - b[0]).slice(0, n).map((x) => x[1]);

  /* ======================= Exams ======================= */
  const LEVELS = [["mixed", "Mixed"], ["easy", "Easier"], ["medium", "Medium"], ["hard", "Harder"]];
  const clock = (s) => `${Math.floor(Math.max(0, s) / 60)}:${String(Math.max(0, Math.round(s)) % 60).padStart(2, "0")}`;
  const EACH = { easy: 45, medium: 75, hard: 120, mixed: 80 }; // seconds a question
  const left = (x) => x.seconds - (Date.now() - Date.parse(x.startedAt)) / 1000;
  function exam(view, ctx) {
    const x = Q().exam, sub = ctx.sub[1];
    if (sub === "result") return result(view);
    if (sub === "run") return x && !x.done ? run(view, x) : R.go("formulas/exam");
    return setup(view, ctx);
  }
  function setup(view, ctx) {
    const cur = Q().exam, past = R.state.examHistory.filter((h) => h.source === "formulas").slice(-5).reverse();
    const cfg = { level: "mixed", count: 10 }, want = ctx.query.path ? [ctx.query.path] : null;
    const box = (p) => `<label class="fqt-check"><input type="checkbox" value="${esc(p.id)}" data-subject="${esc(p.subject)}" ${!want || want.includes(p.id) ? "checked" : ""}><span>${esc(p.section)}<small>${F.pathFormulas(p).length}</small></span></label>`;
    view.innerHTML = `<div class="fq fqt"><div class="fq-top">${back("", "Formula Quest")}</div>${ui.header({ title: "Formula exam", desc: "No hints and no feedback until you submit." })}${draftNote()}
      ${cur && !cur.done ? `<section class="fq-lead is-slim"><div><h2>You have an exam in progress</h2><p>${esc(cur.label)}, ${Object.keys(cur.answers).length} of ${cur.steps.length} answered.${cur.timed ? ` ${left(cur) > 0 ? `${clock(left(cur))} left. The clock is still running.` : "Time is up."}` : ""}</p><div class="fq-lead-act">${ui.link("Continue the exam", "formulas/exam/run", { size: "lg", iconRight: "arrow-right" })}</div></div></section>` : ""}
      <form class="fqt-set" data-form><h2>Topics</h2><p class="fqt-all"><button type="button" class="btn btn-ghost btn-sm" data-all>Select all</button><button type="button" class="btn btn-ghost btn-sm" data-none>Clear</button></p>
        ${subjects().map(([s, title]) => `<fieldset class="fqt-topics"><legend>${esc(title)}</legend>${pathsOf(s).map(box).join("")}</fieldset>`).join("")}
        <h2>Difficulty</h2>${seg("level", LEVELS, "mixed", "Difficulty")}<h2>Questions</h2>${seg("n", [["10", "10"], ["20", "20"], ["30", "30"]], "10", "Number of questions")}
        <label class="switch"><input type="checkbox" data-timed checked><span class="switch-ui"></span><span>Timed <small data-time></small></span></label>
        <p class="fqt-count" role="status" data-count></p>${ui.btn("Start exam", { size: "lg", iconRight: "arrow-right", attrs: "data-start" })}
        <p class="muted small">Original Recalro questions, not past examination questions.</p></form>
      ${past.length ? `<section class="fq-sec"><h2>Recent formula exams</h2><ul class="fqt-past">${past.map((h) => `<li><span><b>${esc(h.label)}</b><small>${R.fmtDate(h.at, { month: "short", day: "numeric" })}${h.seconds ? `, ${clock(h.seconds)}` : ""}</small></span><strong>${h.score}/${h.total}</strong></li>`).join("")}</ul></section>` : ""}</div>`;
    const chosen = () => [...view.querySelectorAll(".fqt-check input:checked")].map((i) => i.value);
    const paint = () => { const ids = [...new Set(chosen().flatMap((id) => F.pathFormulas(F.path(id))))]; view.querySelector("[data-count]").textContent = ids.length ? `Drawn from ${R.plural(ids.length, "formula")}.` : "Choose at least one topic."; view.querySelector("[data-start]").disabled = !ids.length; view.querySelector("[data-time]").textContent = `${clock(cfg.count * EACH[cfg.level])} for ${cfg.count} questions`; return ids; };
    paint();
    view.querySelector("[data-form]").addEventListener("change", paint);
    view.querySelector("[data-form]").addEventListener("submit", (e) => e.preventDefault());
    view.addEventListener("click", async (e) => {
      const l = e.target.closest("[data-level]"), n = e.target.closest("[data-n]"), all = e.target.closest("[data-all]"), none = e.target.closest("[data-none]");
      if (l) { cfg.level = l.dataset.level; setSeg(view, "level", cfg.level); paint(); } else if (n) { cfg.count = +n.dataset.n; setSeg(view, "n", n.dataset.n); paint(); }
      else if (all || none) { view.querySelectorAll(".fqt-check input").forEach((i) => { i.checked = !!all; }); paint(); }
      else if (e.target.closest("[data-start]")) {
        const ids = paint(), picks = chosen(); if (!ids.length) return;
        if (cur && !cur.done && !(await R.confirm({ title: "Replace the exam in progress?", body: "Its answers won't be marked.", confirmLabel: "Start a new exam", cancelLabel: "Keep it" }))) return;
        const btn = view.querySelector("[data-start]"); btn.disabled = true;
        try {
          const use = pick(ids, cfg.count), maps = await mapBundles(use), steps = Z.plan("exam", use.map((id) => maps.get(id)), newSeed(), { limit: cfg.count, level: cfg.level });
          const label = picks.length === 1 ? F.path(picks[0]).section : picks.length === F.paths().length ? "All topics" : `${R.plural(picks.length, "topic")}`;
          Q().exam = { id: R.uid(), label, picks, level: cfg.level, timed: view.querySelector("[data-timed]").checked, seconds: steps.length * EACH[cfg.level], startedAt: new Date().toISOString(), steps, answers: {}, flags: [], i: 0, done: false };
          R.save(); R.go("formulas/exam/run");
        } catch { btn.disabled = false; R.toast("The exam couldn't load. Check your connection.", { icon: "info" }); }
      }
    });
  }
  let runLive = null;
  function run(view, x) {
    if (x.steps.some((s) => !S(s.f))) { // a formula was taken down: drop its questions and keep every other answer with its own question
      const keep = x.steps.map((s, n) => n).filter((n) => S(x.steps[n].f));
      x.answers = Object.fromEntries(keep.map((n, to) => [to, x.answers[n]]).filter(([, a]) => a != null));
      x.flags = keep.map((n, to) => (x.flags.includes(n) ? to : -1)).filter((n) => n >= 0);
      x.i = Math.max(0, keep.filter((n) => n < x.i).length); x.steps = keep.map((n) => x.steps[n]); R.save();
      if (x.steps.length) R.toast("Some questions were removed because their formula is being corrected. Your other answers are safe.", { icon: "info" });
    }
    if (!x.steps.length) { Q().exam = null; R.save(); return R.go("formulas/exam"); }
    x.i = Math.min(x.i, x.steps.length - 1);
    view.innerHTML = '<div class="fq-wait" role="status"><span class="sr-only">Loading your exam</span><i></i><i></i><i></i></div>';
    let timer = 0, dead = false, box = null, keep = () => {};
    mapBundles([...new Set(x.steps.map((s) => s.f))]).then((maps) => { if (!dead) open(maps); }).catch(() => { if (!dead) view.innerHTML = ui.empty({ icon: "info", title: "The exam couldn't load", body: "Your answers are saved. Check your connection and try again.", action: ui.link("Back", "formulas/exam") }); });
    function open(maps) {
      R.setFocusMode(true);
      const N = x.steps.length, has = (n) => x.answers[n] != null;
      view.innerHTML = `<div class="fqs fqx"><header class="fqs-bar"><button type="button" class="icon-btn" data-exit aria-label="Save and leave the exam">${icon("x")}</button><button type="button" class="fqx-nav" data-map aria-haspopup="dialog"><span data-pos></span>${icon("grid")}</button><b class="fqx-time" role="timer" data-time>${x.timed ? clock(left(x)) : "Untimed"}</b></header>
        <div class="fqs-body" data-body tabindex="-1"></div><footer class="fqs-foot"><div class="fqs-act" data-foot></div></footer></div>`;
      const body = view.querySelector("[data-body]"), foot = view.querySelector("[data-foot]");
      keep = () => { if (x.done || !box) return; const v = box.ready() ? box.save() : null; if (v) x.answers[x.i] = v; else delete x.answers[x.i]; R.save(); };
      runLive = { keep: () => keep() };
      function draw() {
        const q = Z.build(x.steps[x.i], maps), flag = x.flags.includes(x.i);
        view.querySelector("[data-pos]").textContent = `Question ${x.i + 1} of ${N}`;
        body.innerHTML = `<article class="fqs-card q-${q.kind}"><p class="fqx-top"><button type="button" class="btn btn-ghost btn-sm" data-flag aria-pressed="${flag}">${icon("flag")}<span>${flag ? "Flagged" : "Flag"}</span></button></p><h1 class="fqs-q">${t(q.prompt.replace("Take a good look, then hide it and build it from memory.", "Build it from memory."))}</h1>${q.show ? big(q.show) : ""}<div data-input></div></article><p class="fq-report-row">${reportBtn()}</p>`;
        const saved = x.answers[x.i];
        box = null; box = answerBox(body.querySelector("[data-input]"), q, { draft: saved || null, change: () => { if (box) keep(); }, enter: () => next() });
        foot.innerHTML = `${ui.btn("Previous", { tone: "ghost", size: "lg", attrs: `data-prev ${x.i ? "" : "disabled"}` })}${x.i + 1 < N ? ui.btn("Next", { size: "lg", attrs: "data-nx", cls: "fqs-main", iconRight: "arrow-right" }) : ui.btn("Submit", { size: "lg", attrs: "data-submit", cls: "fqs-main" })}`;
        window.scrollTo(0, 0);
      }
      const go = (n) => { keep(); x.i = Math.max(0, Math.min(N - 1, n)); R.save(); draw(); body.focus({ preventScroll: true }); };
      const next = () => (x.i + 1 < N ? go(x.i + 1) : submit());
      const map = () => { keep(); R.sheet({ title: "Questions", cls: "fq-sheet", body: `<div class="fqx-map">${x.steps.map((_, n) => `<button type="button" data-goto="${n}" class="${has(n) ? "is-ans" : ""} ${x.flags.includes(n) ? "is-flag" : ""}" ${n === x.i ? 'aria-current="true"' : ""} aria-label="Question ${n + 1}${has(n) ? ", answered" : ", not answered"}${x.flags.includes(n) ? ", flagged" : ""}">${n + 1}</button>`).join("")}</div><p class="muted small">${x.steps.filter((_, n) => has(n)).length} of ${N} answered${x.flags.length ? `, ${x.flags.length} flagged` : ""}</p>${ui.btn("Submit exam", { attrs: "data-sub" })}`,
        onOpen(d, close) { d.addEventListener("click", (e) => { const g = e.target.closest("[data-goto]"); if (g) { close(); go(+g.dataset.goto); } else if (e.target.closest("[data-sub]")) { close(); setTimeout(() => submit(), 200); } }); } }); };
      async function submit(auto) {
        if (x.done) return; keep();
        const open = N - Object.keys(x.answers).length;
        if (!auto && !(await R.confirm({ title: "Submit your exam?", body: open ? `${R.plural(open, "question is", "questions are")} unanswered and will score zero.` : "You've answered every question.", confirmLabel: "Submit", cancelLabel: "Keep working" }))) return;
        if (x.done) return; // time ran out while the question was open
        clearInterval(timer); x.done = true; x.auto = !!auto; x.finishedAt = new Date().toISOString();
        x.spent = Math.round(Math.min(x.timed ? x.seconds : Infinity, (Date.now() - Date.parse(x.startedAt)) / 1000));
        x.results = x.steps.map((s, n) => { const q = Z.build(s, maps), a = x.answers[n], g = a ? Z.grade(q, a.text ?? a.val) : null; return { f: s.f, skill: q.skill, ok: !!g?.ok, answered: !!a, why: g && !g.ok ? g.why || "" : "", item: q.item, built: q.kind === "build" && q.skill === "recall" }; });
        x.xp = 0;
        x.results.forEach((r, n) => { if (r.answered) x.xp += F.answer({ f: maps.get(r.f), skill: r.skill, item: r.item, correct: r.ok, built: r.built, session: x.id, id: `${x.id}:${n}` }, false).xp; });
        F.schedule(x.results.filter((r) => r.answered).map((r) => ({ formula: r.f, skill: r.skill, correct: r.ok })));
        x.score = x.results.filter((r) => r.ok).length;
        if (!R.state.examHistory.some((h) => h.id === x.id)) R.state.examHistory.push({ id: x.id, subject: "formulas", label: `Formulas: ${x.label}`, mode: "exam", source: "formulas", score: x.score, total: N, at: x.finishedAt, timed: x.timed, seconds: x.spent, questions: x.results.map((r) => ({ qid: r.item, topic: `formula:${r.f}`, correct: r.ok })) });
        R.record({ id: `${x.id}:end`, t: "exam", mode: "exam", source: "formulas", score: x.score, total: N, xp: 0 }, false);
        R.setFocusMode(false); R.go("formulas/exam/result");
      }
      draw();
      if (x.timed) {
        const tick = () => { const s = left(x), el = view.querySelector("[data-time]"); if (!el) return clearInterval(timer); el.textContent = clock(s); el.classList.toggle("is-low", s <= 60); if (s <= 0) submit(true); };
        timer = setInterval(tick, 1000); tick();
      }
      view.addEventListener("click", (e) => {
        const b = (k) => e.target.closest(`[data-${k}]`);
        if (b("report")) { keep(); const s = x.steps[x.i]; return report({ id: s.f, where: `exam question ${x.i + 1}`, prompt: Z.build(s, maps).prompt, ref: s }); }
        if (b("exit")) return R.go("formulas/exam"); if (b("map")) return map(); if (b("prev")) return go(x.i - 1); if (b("nx")) return next(); if (b("submit")) return submit();
        if (b("flag")) { const i = x.flags.indexOf(x.i), on = i < 0; on ? x.flags.push(x.i) : x.flags.splice(i, 1); R.save(); b("flag").setAttribute("aria-pressed", String(on)); b("flag").querySelector("span").textContent = on ? "Flagged" : "Flag"; }
      });
    }
    return () => { keep(); dead = true; clearInterval(timer); runLive = null; R.setFocusMode(false); };
  }
  F.examLeave = () => { if (runLive) { runLive.keep(); const x = Q().exam; if (x && !x.done) R.toast(x.timed ? "Exam saved. The clock keeps running." : "Exam saved. Continue any time.", { icon: "clock" }); } };
  function result(view) {
    const x = Q().exam;
    if (!x?.done) { view.innerHTML = ui.empty({ icon: "clipboard", title: "No exam results to show", body: "Only your latest formula exam can be reviewed in full.", action: ui.link("Formula exams", "formulas/exam") }); return; }
    const N = x.results.length, pct = Math.round((x.score / N) * 100), count = (key) => { const m = new Map(); x.results.forEach((r) => { const k = key(r), b = m.get(k) || { ok: 0, n: 0 }; b.n++; if (r.ok) b.ok++; m.set(k, b); }); return [...m]; };
    const bars = (list) => R.chart.hbars(list.map(([l, b]) => ({ label: l, value: (b.ok / b.n) * 100, sub: `${b.ok} of ${b.n} correct` })));
    // A shared formula counts under the topic that was chosen for this exam.
    const topicOf = (id) => ((x.picks || []).map(F.path).find((p) => p && F.pathFormulas(p).includes(id)) || F.path(S(id)?.path))?.section || "Other";
    const fix = count((r) => r.f).filter(([, b]) => b.ok < b.n).sort((a, b) => a[1].ok / a[1].n - b[1].ok / b[1].n);
    view.innerHTML = `<div class="fq fqt"><div class="fq-top">${back("exam", "Formula exams")}</div>${ui.header({ title: "Exam results", desc: `${esc(x.label)}. ${R.fmtDate(x.finishedAt, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}${x.auto ? ". Submitted when time ran out" : ""}` })}
      <section class="fq-lead is-slim fqx-score">${ui.ring(pct, { size: 112, label: `${pct}%`, aria: `Score ${pct}%` })}<div><h2>${x.score} of ${N} correct</h2><p>${clock(x.spent)} taken. +${x.xp} XP.</p></div></section>
      <div class="fq-cols"><section class="card"><h2>By topic</h2>${bars(count((r) => topicOf(r.f)))}</section><section class="card"><h2>By skill</h2>${bars(count((r) => F.SKILL[r.skill]))}</section></div>
      ${fix.length ? `<section class="fq-sec"><h2>Learn these next</h2><ul class="fqt-fix">${fix.slice(0, 8).map(([id, b]) => S(id) ? `<li><span class="fq-row-tex">${tex(S(id).tex)}</span><span><b>${esc(S(id).name)}</b><small>${b.ok} of ${b.n} correct</small></span><span class="fqt-act"><a class="btn btn-soft btn-sm" href="${href(`formula/${encodeURIComponent(id)}`)}">Learn it</a><button type="button" class="btn btn-ghost btn-sm" data-focus="${esc(id)}">Practise</button></span></li>` : "").join("")}</ul></section>` : `<p class="fq-end">${icon("check-circle")}<span><b>Every answer was right.</b> These formulas will come back for revision.</span></p>`}
      <section class="fq-sec"><h2>Every question</h2><div class="fqt-review" data-review><div class="fq-wait"><i></i><i></i><i></i></div></div></section>
      <div class="fq-lead-act">${ui.link("New exam", "formulas/exam", { icon: "refresh" })}${ui.link("Exam readiness", "readiness?subject=formulas", { tone: "soft", icon: "gauge" })}</div></div>`;
    view.addEventListener("click", (e) => { const r = e.target.closest("[data-report]"); if (r) { const s = x.steps[+r.dataset.n]; return report({ id: s.f, where: `exam results, question ${+r.dataset.n + 1}`, prompt: r.closest("details").querySelector("summary b").textContent, ref: s }); } });
    view.addEventListener("click", (e) => { const b = e.target.closest("[data-focus]"); if (b) start({ kind: "focus", formula: b.dataset.focus, formulas: [b.dataset.focus], title: `Practise: ${S(b.dataset.focus).name}`, back: "formulas/exam/result" }); });
    let dead = false;
    mapBundles([...new Set(x.steps.map((s) => s.f).filter(S))]).then((maps) => {
      const host = view.querySelector("[data-review]"); if (dead || !host) return;
      host.innerHTML = x.steps.map((s, n) => { const r = x.results[n]; if (!maps.has(s.f)) return ""; const q = Z.build(s, maps); return `<details data-n="${n}" class="${r.ok ? "is-ok" : "is-bad"}"><summary>${icon(r.ok ? "check" : r.answered ? "x" : "info")}<span><b>${n + 1}. ${t(q.prompt)}</b><small>${r.ok ? "Correct" : r.answered ? "Incorrect" : "Not answered"}</small></span></summary><div></div></details>`; }).join("");
      host.addEventListener("toggle", (e) => {
        const d = e.target; if (!d.open || d.dataset.done) return; d.dataset.done = "1";
        const n = +d.dataset.n, q = Z.build(x.steps[n], maps), a = x.answers[n], r = x.results[n], el = d.querySelector("div");
        el.innerHTML = `${q.show ? big(q.show) : ""}<div data-input></div>${!r.ok && r.why ? `<p>${t(r.why)}</p>` : ""}${q.answerTex ? `<div class="fqs-ans"><small>Correct answer</small>${tex(q.answerTex)}</div>` : ""}${q.steps?.length ? `<ol class="fqs-work">${q.steps.map((y) => `<li>${t(y)}</li>`).join("")}</ol>` : `<p>${t(q.explain)}</p>`}<p><a href="${href(`formula/${encodeURIComponent(q.f.id)}`)}">Open ${esc(q.f.name)}</a></p>${reportBtn(`data-n="${n}"`)}`;
        if (a) { const b = answerBox(el.querySelector("[data-input]"), q, { draft: a, locked: () => true, review: true, uid: n }); b.paint(Z.grade(q, a.text ?? a.val)); }
      }, true);
    }).catch(() => { const h = view.querySelector("[data-review]"); if (h) h.innerHTML = `<p>The questions couldn't load. Check your connection.</p>`; });
    return () => { dead = true; };
  }

  /* ======================= Progress ======================= */
  function progress(view) {
    const a = F.analytics(), ids = idsOf(""), n = (v) => (v == null ? "—" : `${v}%`);
    const COUNT = [["discovered", "Discovered", "eye"], ["learning", "Learning", "bulb"], ["understood", "Understood", "check"], ["mastered", "Mastered", "award"], ["due", "Due for revision", "clock"]];
    view.innerHTML = `<div class="fq fqt"><div class="fq-top">${back("", "Formula Quest")}</div>${ui.header({ title: "Formula progress", desc: "Worked out from the answers you've given, nothing else." })}
      ${!a.answers ? ui.empty({ icon: "chart", title: "Your progress starts with your first answer", body: "Learn a formula or try a practice round, and this page fills in.", action: ui.link("Choose a path", "formulas") }) : `
      <ul class="fqt-tiles">${COUNT.map(([k, l, ic]) => `<li>${icon(ic)}<b>${a.count[k]}</b><span>${l}</span></li>`).join("")}</ul><p class="muted small">Of ${ids.length} formulas. Each one is counted at the highest stage it has reached.</p>
      <div class="fq-cols"><section class="card"><h2>Accuracy</h2><dl class="fq-nums"><div><dt>Recall</dt><dd>${n(a.recall.pct)}</dd></div><div><dt>Calculations</dt><dd>${n(a.calc.pct)}</dd></div></dl><p class="muted small">First tries without hints: ${a.recall.n} recall and ${a.calc.n} calculation answers.</p></section>
        <section class="card"><h2>Consistency</h2><div class="fqt-days" role="img" aria-label="Practised formulas on ${a.days.filter((d) => d.n).length} of the last 28 days">${a.days.map((d) => `<i class="${d.n ? "is-on" : ""}" data-tip="${esc(R.fmtDate(d.day))}: ${R.plural(d.n, "answer")}"></i>`).join("")}</div><p>${a.days.filter((d) => d.n).length} of the last 28 days. Streak now ${R.plural(a.streak.current, "day")}, best ${R.plural(a.streak.best, "day")}.</p></section></div>
      <section class="card"><h2>Improvement over time</h2>${a.weeks.filter((w) => w.pct != null).length >= 2 ? R.chart.line(a.weeks.map((w) => R.fmtDate(w.day)), [{ name: "Right first time", color: "var(--teal)", values: a.weeks.map((w) => w.pct) }], { max: 100, unit: "%", aria: "Weekly share of formula answers right first time" }) + R.chart.table(["Week of", "Right first time", "Answers"], a.weeks.filter((w) => w.n).map((w) => [R.fmtDate(w.day), `${w.pct}%`, w.n])) : `<p>This chart needs answers from at least two different weeks.</p>`}</section>
      <section class="card"><h2>Subjects</h2>${a.subjects.length ? `${R.chart.hbars(a.subjects.map((s) => ({ label: s.title, value: s.pct, sub: `${s.ok} of ${s.n} right first time` })))}<p>${a.strongest ? `Strongest: <b>${esc(a.strongest.title)}</b>. Needs most work: <b>${esc(a.weakest.title)}</b>.` : "Answer at least 8 questions in two subjects to compare them."}</p>` : ""}</section>`}</div>`;
  }

  F.tools = { book, practice, exam, progress };
  F._test = { sameMaths, find, norm, poolFor, setSheet: (s) => { sheet = s; } };
})();
