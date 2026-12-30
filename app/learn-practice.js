/* ==========================================================================
   Built-in library content in Quick Practice, the Exam Simulator and Exam
   Readiness. Reuses the lesson engine (R.learn.engine): the same item cards,
   grading and answer recording, so every answer updates lesson progress,
   weak concepts, retention, XP and quests exactly as it does in a lesson.

   Quick Practice   #/app/practice[?mode=subject|topic|mixed|weak|studied|missed&subject=&topic=]
   Exam Simulator   #/app/exam[?source=library]
   Exam Readiness   #/app/readiness?subject=lib:<subject> | course:<course id>

   Question sources are always labelled. Library questions are original
   Recalro practice questions; AI lesson questions are AI-generated. Neither
   is ever presented as an official university examination question.
   In-progress practice and exams are saved (R.state.learn.quick / .exam) and
   resume after a reload or on another device.
   ========================================================================== */
(function () {
  "use strict";
  const R = window.R, ui = R.ui, esc = R.esc, icon = R.icon;
  const E = () => R.learn.engine;
  const L = () => E().L();
  const DAY = 864e5;
  const now = () => new Date().toISOString();
  const fmtClock = (s) => `${Math.floor(Math.max(0, s) / 60)}:${String(Math.max(0, Math.round(s)) % 60).padStart(2, "0")}`;
  const DIFFS = [["mixed", "Mixed"], ["easy", "Easy"], ["medium", "Medium"], ["hard", "Hard"]];
  const difficultyOf = (it) => it.difficulty || (it.use === "check" ? "easy" : "medium");
  const loading = (msg) => `<div class="pq-loading" role="status"><span class="pq-skel"></span><span class="pq-skel"></span><span class="pq-skel short"></span><span class="sr-only">${esc(msg)}</span></div>`;

  /* ---------- Sources and labels ---------- */
  function sourceLabel(topic) {
    if (topic.ai) return `<span class="lx-src is-ai">${icon("sparkles")}AI-generated question · not reviewed</span>`;
    if (topic.review?.state === "published") return `<span class="lx-src is-ok">${icon("check-circle")}Recalro practice question · reviewed</span>`;
    return `<span class="lx-src is-draft">${icon("info")}Recalro practice question · draft, not yet reviewed</span>`;
  }
  const NOT_OFFICIAL = "These are original Recalro practice questions, not past examination questions from any university.";

  /* ---------- Topic and item pools ---------- */
  const libTopicIds = (subject) => Object.entries(R.library.index()?.topics || {}).filter(([, t]) => !subject || t.subject === subject).map(([id]) => id);
  const aiTopicIds = () => Object.keys(L().ai);
  async function loadTopics(ids) {
    const got = await Promise.all(ids.map((id) => E().getTopic(L().ai[id] ? "ai" : "lesson", id).catch(() => null)));
    return got.filter(Boolean);
  }
  function lastResults() { const m = new Map(); R.state.activity.forEach((a) => { if (a.t === "learn" && a.item) m.set(a.item, !!a.correct); }); return m; }
  const studiedIds = () => [...new Set(R.state.activity.filter((a) => (a.t === "learn" || a.t === "lesson") && a.topic).map((a) => a.topic))].filter((id) => R.library.topicSummary(id) || L().ai[id]);
  const weakIds = () => new Set(E().weakConcepts().map((w) => w.id));
  /* Topics a mode draws from. */
  function topicIdsFor(cfg) {
    if (cfg.mode === "topic") return cfg.topics?.length ? cfg.topics : cfg.topic ? [cfg.topic] : [];
    if (cfg.mode === "studied" || cfg.mode === "weak" || cfg.mode === "missed") {
      const ids = studiedIds();
      return cfg.subject ? ids.filter((id) => R.library.topicSummary(id)?.subject === cfg.subject) : ids;
    }
    const ids = libTopicIds(cfg.subject);
    return cfg.includeAI && !cfg.subject ? [...ids, ...aiTopicIds()] : ids;
  }
  /* Item pool. Quick Practice keeps mastery-check items out, so a later mastery check stays a fair test;
     the Exam Simulator and "missed questions" use every item. */
  function poolFor(cfg, topics, forExam) {
    let pairs = topics.flatMap((t) => (t.items || []).filter((it) => forExam || cfg.mode === "missed" || it.use !== "assess").map((it) => ({ t, it })));
    if (cfg.mode === "weak") { const w = weakIds(); pairs = pairs.filter(({ it }) => (it.concepts || []).some((c) => w.has(c))); }
    if (cfg.mode === "missed") { const last = lastResults(); pairs = pairs.filter(({ it }) => last.get(it.id) === false); }
    let toppedUp = false;
    if (cfg.difficulty && cfg.difficulty !== "mixed") {
      const exact = pairs.filter(({ it }) => difficultyOf(it) === cfg.difficulty);
      if (exact.length >= Math.min(cfg.count || 5, pairs.length)) pairs = exact;
      else { toppedUp = exact.length < pairs.length; pairs = [...exact, ...E().shuffle(pairs.filter((p) => !exact.includes(p)))]; return { pairs, toppedUp, ordered: true }; }
    }
    return { pairs, toppedUp, ordered: false };
  }
  /* Order for practice: weak concepts first, then never-answered items, then the rest (each group shuffled). */
  function practiceOrder(pairs) {
    const w = weakIds(), last = lastResults();
    const rank = ({ it }) => ((it.concepts || []).some((c) => w.has(c)) ? 0 : !last.has(it.id) ? 1 : last.get(it.id) === false ? 1 : 2);
    return E().shuffle(pairs).sort((a, b) => rank(a) - rank(b));
  }
  /* Spread an exam across topics instead of taking everything from one. */
  function spread(pairs, n) {
    const by = new Map(); E().shuffle(pairs).forEach((p) => { const k = p.t.id; if (!by.has(k)) by.set(k, []); by.get(k).push(p); });
    const out = [], lists = [...by.values()];
    while (out.length < n && lists.some((l) => l.length)) for (const l of lists) { if (l.length && out.length < n) out.push(l.shift()); }
    return out;
  }
  const subjectsWithLessons = () => R.library.subjectsWithLessons();
  const findTopic = (topics, id) => topics.find((t) => t.id === id);

  /* ======================= QUICK PRACTICE ======================= */
  const MODES = [
    ["subject", "By subject", "book", "Questions from one subject"],
    ["topic", "By topic", "target", "Focus on a single topic"],
    ["mixed", "Mixed topics", "grid", "A mix across subjects"],
    ["weak", "Weak concepts", "flag", "Concepts you've been missing"],
    ["studied", "Studied topics", "brain", "Topics you've already started"],
    ["missed", "Missed questions", "refresh", "Questions you got wrong last time"],
  ];
  function practiceSetup(view, ctx, { ownQuestions }) {
    const q = ctx.query, subs = subjectsWithLessons();
    const cfg = { mode: MODES.some((m) => m[0] === q.mode) ? q.mode : "subject", subject: q.subject && R.library.subject(q.subject) ? q.subject : subs[0]?.id || "", topic: q.topic || "", difficulty: "mixed", count: 5 };
    if (q.topic && R.library.topicSummary(q.topic)) { cfg.mode = q.mode || "topic"; cfg.subject = R.library.topicSummary(q.topic).subject; }
    const active = L().quick && !L().quick.done ? L().quick : null;
    const counts = { weak: weakIds().size, studied: studiedIds().length, missed: [...lastResults().values()].filter((v) => v === false).length };
    view.innerHTML = `${ui.header({ eyebrow: "Study tools", title: "Quick practice", desc: "Practise Recalro's built-in topics. No uploads needed: every answer updates your lesson progress and weak spots." })}
      ${R.formulas?.slotHTML?.("practice") || ""}
      ${ownQuestions ? `<p class="lx-source-switch">${icon("info")}<span>Practising Recalro topics. <a href="#/app/practice?source=mine">Use your own question set instead</a>.</span></p>` : ""}
      ${active ? `<a class="pq-resume" href="#/app/practice?resume=1">${icon("play")}<span><b>Resume your practice</b><small>${esc(active.label)} · question ${Math.min(active.index + 1, active.queue.length)} of ${active.queue.length}</small></span>${icon("chevron-right")}</a>` : ""}
      ${!subs.length && !aiTopicIds().length ? ui.empty({ icon: "book", title: "No built-in topics to practise yet", body: "Reviewed lessons appear here once they're published. Meanwhile, search a topic for an AI lesson (clearly labelled) and practise it here.", action: ui.link("Go to Learn", "learn", { icon: "search" }) }) : `
      <form class="lx-setup card" id="qpForm">
        <fieldset class="lx-modes"><legend class="label">What do you want to practise?</legend>
          ${MODES.map(([id, label, ic, sub]) => { const n = counts[id]; const off = n === 0; return `<label class="lx-mode ${off ? "is-off" : ""}"><input type="radio" name="mode" value="${id}" ${cfg.mode === id ? "checked" : ""} ${off ? "disabled" : ""}><span>${icon(ic)}<b>${label}</b><small>${off ? "Nothing yet" : n != null ? `${sub} · ${n}` : sub}</small></span></label>`; }).join("")}
        </fieldset>
        <div class="lx-setup-row">
          <div class="field" data-for="subject topic weak studied missed"><label for="qpSubject">Subject</label><select id="qpSubject"><option value="">All subjects</option>${subs.map((s) => `<option value="${s.id}" ${s.id === cfg.subject ? "selected" : ""}>${esc(s.title)}</option>`).join("")}</select></div>
          <div class="field" data-for="topic"><label for="qpTopic">Topic</label><select id="qpTopic"></select></div>
        </div>
        <div class="field"><span class="label" id="qpDiffL">Difficulty</span>${ui.segmented("qpdiff", DIFFS, "mixed")}</div>
        <div class="field"><span class="label">Questions</span>${ui.segmented("qpcount", [["5", "5"], ["10", "10"], ["15", "15"]], "5")}</div>
        <p class="hint" id="qpAvail" aria-live="polite"></p>
        <div class="lx-setup-actions">${ui.btn("Start practice", { icon: "play", size: "lg", attrs: 'type="submit" data-qp-start' }).replace('type="button" ', "")}</div>
        <p class="muted small">${icon("info")} ${NOT_OFFICIAL} Hinted answers count as practice, not as proof you understand.</p>
      </form>`}`;
    const form = R.$("#qpForm", view);
    if (!form) return;
    const topicSel = R.$("#qpTopic", view), subjSel = R.$("#qpSubject", view);
    const fillTopics = () => {
      const ids = libTopicIds(subjSel.value);
      const ai = subjSel.value ? [] : aiTopicIds();
      topicSel.innerHTML = [...ids.map((id) => `<option value="${id}" ${id === cfg.topic ? "selected" : ""}>${esc(R.library.topicSummary(id).title)}</option>`), ...ai.map((id) => `<option value="${id}">AI · ${esc(L().ai[id].title)}</option>`)].join("");
    };
    let topicsCache = new Map();
    const avail = async () => {
      cfg.mode = form.mode.value; cfg.subject = subjSel.value; cfg.topic = topicSel.value;
      R.$$("[data-for]", form).forEach((el) => { el.hidden = !el.dataset.for.split(" ").includes(cfg.mode); });
      if (cfg.mode === "mixed") cfg.subject = "";
      const ids = topicIdsFor(cfg).filter((id) => cfg.mode !== "topic" || id === cfg.topic);
      const missing = ids.filter((id) => !topicsCache.has(id));
      if (missing.length) (await loadTopics(missing)).forEach((t) => topicsCache.set(t.id, t));
      const { pairs, toppedUp } = poolFor(cfg, ids.map((id) => topicsCache.get(id)).filter(Boolean), false);
      const out = R.$("#qpAvail", view); if (!out) return 0;
      out.textContent = pairs.length ? `${R.plural(pairs.length, "question")} available${toppedUp ? `; not enough ${cfg.difficulty} ones, so others are mixed in` : ""}.` : "No questions match. Try another subject, topic or mode.";
      R.$("[data-qp-start]", view).disabled = !pairs.length;
      return pairs.length;
    };
    fillTopics(); avail();
    form.addEventListener("change", (e) => { if (e.target === subjSel) fillTopics(); avail(); });
    view.addEventListener("click", (e) => {
      const s = e.target.closest("[data-seg]"); if (!s || !form.contains(s)) return;
      R.$$(`[data-seg='${s.dataset.seg}']`, form).forEach((b) => { b.classList.toggle("is-on", b === s); b.setAttribute("aria-checked", String(b === s)); });
      if (s.dataset.seg === "qpdiff") cfg.difficulty = s.dataset.value; else cfg.count = Number(s.dataset.value);
      avail();
    });
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const ids = topicIdsFor(cfg).filter((id) => cfg.mode !== "topic" || id === cfg.topic);
      const topics = await loadTopics(ids);
      const pool = poolFor(cfg, topics, false);
      const picked = (pool.ordered ? pool.pairs : practiceOrder(pool.pairs)).slice(0, cfg.count);
      if (!picked.length) { R.toast("No questions match. Try another option.", { icon: "info" }); return; }
      const subj = cfg.subject && R.library.subject(cfg.subject);
      const label = { subject: subj?.title || "All subjects", topic: R.library.topicSummary(cfg.topic)?.title || L().ai[cfg.topic]?.title || "Topic", mixed: "Mixed topics", weak: "Weak concepts", studied: "Studied topics", missed: "Missed questions" }[cfg.mode];
      L().quick = { id: R.uid(), label, config: { ...cfg }, queue: picked.map(({ t, it }) => ({ topic: t.id, item: it.id })), index: 0, answers: {}, xp: 0, startedAt: now(), done: false };
      R.save();
      practiceRun(view);
    });
  }

  async function practiceRun(view) {
    const run = L().quick;
    if (!run) return R.go("practice");
    view.innerHTML = loading("Loading practice…");
    const topics = await loadTopics([...new Set(run.queue.map((x) => x.topic))]);
    if (!view.isConnected) return;
    const live = run.queue.filter((x) => findTopic(topics, x.topic)?.items.some((i) => i.id === x.item));
    if (!live.length) { L().quick = null; R.save(); return R.go("practice"); }
    run.queue = live;
    const shim = { answers: run.answers, set updatedAt(v) { run.updatedAt = v; } };
    const current = () => { const x = run.queue[run.index]; const t = findTopic(topics, x.topic); return { t, it: t.items.find((i) => i.id === x.item) }; };
    const draw = () => {
      if (run.index >= run.queue.length) return finish();
      const { t, it } = current(), st = run.answers[it.id], answered = !!st?.tries?.length;
      view.innerHTML = `<div class="practice lx-qp">
        <div class="fc-bar"><a class="icon-btn" href="#/app/practice" aria-label="Pause practice">${icon("x")}</a>${ui.progress((run.index / run.queue.length) * 100, { label: "Practice progress" })}<span class="fc-count">${run.index + 1} / ${run.queue.length}</span><span class="fc-xp">${icon("bolt")}<b>${run.xp}</b></span></div>
        <div class="lx-qp-meta">${sourceLabel(t)}<a href="#/app/${E().topicRoute(t.id)}">${esc(t.title)}</a></div>
        <div class="lx-qp-card" data-qp-item>${E().itemHTML(it, st, { mode: "learn" })}</div>
        ${answered ? `<div class="lx-qp-next"><button type="button" class="btn btn-primary btn-lg" data-qp-next>${run.index + 1 >= run.queue.length ? "See results" : "Next question"}${icon("arrow-right")}</button></div>` : ""}
      </div>`;
      R.math?.render?.(view);
      (R.$("[data-qp-next]", view) || R.$(".lx-opt, [data-free]", view))?.focus({ preventScroll: true });
    };
    const finish = () => {
      run.done = true;
      const res = run.queue.map((x) => { const tries = run.answers[x.item]?.tries || []; const first = tries[0]; return { ...x, correct: !!first?.correct, assisted: !!first?.assisted, answered: !!first }; });
      const score = res.filter((r) => r.correct).length;
      R.state.examHistory.push({ id: R.uid(), subject: run.config.subject ? `lib:${run.config.subject}` : "mixed", mode: "practice", source: "library", score, total: res.length, at: now(), questions: res.map((r) => ({ qid: r.item, topic: r.topic, correct: r.correct })) });
      R.record({ t: "exam", mode: "practice", source: "library", libSubject: run.config.subject || undefined, score, total: res.length, xp: 0 });
      const missedConcepts = new Map();
      res.filter((r) => !r.correct).forEach((r) => { const t = findTopic(topics, r.topic), it = t.items.find((i) => i.id === r.item); (it.concepts || []).forEach((c) => missedConcepts.set(c, { t, title: t.concepts.find((x) => x.id === c)?.title || c })); });
      const pct = res.length ? (score / res.length) * 100 : 0;
      view.innerHTML = `<div class="session-complete"><div class="sc-badge ${pct >= 80 ? "" : "sc-neutral"}">${icon(pct >= 80 ? "star" : "zap")}</div>
        <h1>${pct === 100 ? "Perfect round!" : pct >= 60 ? "Good practice" : "Keep going"}</h1><p>${score} of ${res.length} correct first time · +${run.xp} XP</p>
        <ol class="recap">${res.map((r) => { const t = findTopic(topics, r.topic), it = t.items.find((i) => i.id === r.item); return `<li class="${r.correct ? "ok" : "bad"}">${icon(r.correct ? "check" : "x")}<span>${E().mdi(it.prompt.split("\n")[0])}${r.assisted ? ' <small class="muted">(with a hint)</small>' : ""}</span></li>`; }).join("")}</ol>
        ${missedConcepts.size ? `<div class="lx-qp-revise"><h2>Revise next</h2><ul>${[...missedConcepts.values()].slice(0, 4).map(({ t, title }) => `<li><b>${esc(title)}</b><small>${esc(t.title)}</small><a class="btn btn-soft btn-sm" href="#/app/${E().lessonRoute(t.id)}">Open lesson</a></li>`).join("")}</ul></div>` : ""}
        <div class="sc-actions">${ui.btn("Practise again", { icon: "refresh", attrs: "data-qp-again" })}${missedConcepts.size ? ui.link("Practise weak concepts", "practice?mode=weak", { tone: "soft" }) : ui.link("Back to the Library", "learn", { tone: "soft" })}</div></div>`;
      R.save();
      if (pct >= 80) setTimeout(() => R.burst?.(R.$(".sc-badge", view), { count: 26, spread: 130 }), 150);
      R.math?.render?.(view);
    };
    draw();
    view.addEventListener("click", (e) => {
      if (e.target.closest("[data-qp-again]")) { L().quick = null; R.save(); R.go(`practice?mode=${run.config.mode}${run.config.subject ? `&subject=${run.config.subject}` : ""}`); return; }
      if (e.target.closest("[data-qp-next]")) { run.index++; R.save(); draw(); return; }
      const box = e.target.closest("[data-qp-item]"); if (!box || run.done) return;
      const { t, it } = current();
      const opt = e.target.closest(".lx-opt");
      if (opt && !opt.disabled) { R.$$(".lx-opt", box).forEach((o) => { o.setAttribute("aria-checked", String(o === opt)); o.classList.toggle("is-picked", o === opt); }); return; }
      if (e.target.closest("[data-hint]")) { (run.answers[it.id] = run.answers[it.id] || { tries: [], hint: false }).hint = true; R.save(); draw(); return; }
      const check = e.target.closest("[data-check]");
      if (check) {
        const value = E().readValue(box, it), err = R.$("[data-err]", box);
        if (value == null || E().grade(it, value) === null) { err.hidden = false; err.textContent = it.type === "numeric" ? "Enter a number to check." : value == null ? "Choose or type an answer first." : "That answer couldn't be read. Try again."; return; }
        const r = E().recordAnswer(t, shim, it, value, "practice", check);
        run.xp += r?.xp || 0; R.save(); draw();
      }
    });
    view.addEventListener("keydown", (e) => { if (e.key === "Enter" && e.target.matches("[data-free]")) { e.preventDefault(); R.$("[data-check]", view)?.click(); } });
  }

  function practice(view, ctx, opts = {}) {
    view.innerHTML = loading("Loading practice…");
    R.library.load().catch(() => null).then(() => {
      if (!view.isConnected) return;
      if (ctx.query.resume && L().quick && !L().quick.done) return practiceRun(view);
      practiceSetup(view, ctx, opts);
    });
  }

  /* ======================= EXAM SIMULATOR ======================= */
  const examState = () => L().exam || null;
  const secondsLeft = (x) => (x.timed ? Math.max(0, Math.round(x.seconds - (Date.now() - Date.parse(x.startedAt)) / 1000)) : null);
  function examSetup(view, ctx, { ownQuestions }) {
    const subs = subjectsWithLessons(), hasAI = aiTopicIds().length > 0;
    const history = R.state.examHistory.filter((h) => h.source === "library" && h.mode === "exam").slice(-6).reverse();
    const cfg = { subject: ctx.query.subject && R.library.subject(ctx.query.subject) ? ctx.query.subject : "", topics: null, difficulty: "mixed", count: 10, timed: true, includeAI: false };
    view.innerHTML = `${ui.header({ eyebrow: "Study tools", title: "Exam simulator", desc: "Build a mock exam from Recalro's built-in topics. Timed or untimed, with a full review at the end." })}
      ${R.formulas?.slotHTML?.("exam") || ""}
      ${ownQuestions ? `<p class="lx-source-switch">${icon("info")}<span>Using Recalro topics. <a href="#/app/exam?source=mine">Use your own question set instead</a>.</span></p>` : ""}
      ${!subs.length && !hasAI ? ui.empty({ icon: "clipboard", title: "No built-in topics for an exam yet", body: "Reviewed lessons appear here once they're published. You can also build an exam from AI lessons you've generated.", action: ui.link("Go to Learn", "learn", { icon: "search" }) }) : `
      <div class="grid-12">
        ${ui.card(`<form class="form exam-setup lx-setup" id="lxExamForm">
            <div class="field"><label for="lxExSubject">Subject</label><select id="lxExSubject"><option value="">All subjects (mixed)</option>${subs.map((s) => `<option value="${s.id}" ${s.id === cfg.subject ? "selected" : ""}>${esc(s.title)}</option>`).join("")}</select></div>
            <fieldset class="field lx-topic-pick"><legend class="label">Topics</legend><div id="lxExTopics" class="lx-checks"></div></fieldset>
            ${hasAI ? `<label class="switch"><input type="checkbox" id="lxExAI"><span class="switch-ui"></span><span>Include questions from my AI lessons <small>(labelled AI-generated)</small></span></label>` : ""}
            <div class="field"><span class="label">Difficulty</span>${ui.segmented("lxexdiff", DIFFS, "mixed")}</div>
            <div class="field"><span class="label">Questions</span>${ui.segmented("lxexcount", [["10", "10"], ["20", "20"], ["30", "30"], ["all", "All"]], "10")}<small class="hint" id="lxExAvail" aria-live="polite"></small></div>
            <label class="switch"><input type="checkbox" id="lxExTimed" checked><span class="switch-ui"></span><span>Timed exam <small id="lxExTime"></small></span></label>
            ${ui.btn("Start exam", { icon: "play", size: "lg", attrs: 'type="submit" data-lxex-start' }).replace('type="button" ', "")}
          </form>`, { title: "Configure your exam", icon: "clipboard", cls: "span-7" })}
        ${ui.card(`<ul class="exam-rules"><li>${icon("clock")}Timed exams allow 90 seconds per question and submit automatically when time runs out.</li><li>${icon("flag")}Flag questions to revisit before you submit.</li><li>${icon("grid")}Jump between questions with the navigator.</li><li>${icon("check-circle")}Full results with explanations and what to revise next.</li><li>${icon("refresh")}Your exam is saved as you go, so a lost connection or reload won't lose it.</li></ul><p class="muted small">${NOT_OFFICIAL}</p>`, { title: "How it works", icon: "info", cls: "span-5" })}
        ${ui.card(history.length ? `<div class="table-wrap"><table class="table"><thead><tr><th>Date</th><th>Exam</th><th>Score</th><th>Time</th></tr></thead><tbody>${history.map((h) => `<tr><td>${R.fmtDate(h.at, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</td><td>${esc(h.label || "Mixed")}</td><td><b>${h.score}/${h.total}</b> ${ui.pill(R.pct((h.score / Math.max(1, h.total)) * 100), h.score / Math.max(1, h.total) >= 0.7 ? "teal" : "orange")}</td><td>${h.seconds ? fmtClock(h.seconds) : "—"}</td></tr>`).join("")}</tbody></table></div>` : `<p class="muted small">Your built-in exams will appear here.</p>`, { title: "Recent exams", icon: "clock", cls: "span-12" })}
      </div>`}`;
    const form = R.$("#lxExamForm", view);
    if (!form) return;
    const cache = new Map();
    const box = R.$("#lxExTopics", view), subjSel = R.$("#lxExSubject", view);
    const drawTopics = () => {
      const ids = libTopicIds(subjSel.value);
      box.innerHTML = ids.length ? ids.map((id) => `<label class="lx-check"><input type="checkbox" value="${id}" checked><span>${esc(R.library.topicSummary(id).title)}</span></label>`).join("") : `<p class="muted small">No lessons in this subject yet.</p>`;
    };
    const chosen = () => { const ids = R.$$("input:checked", box).map((i) => i.value); if (R.$("#lxExAI", view)?.checked && !subjSel.value) ids.push(...aiTopicIds()); return ids; };
    const avail = async () => {
      const ids = chosen(); const miss = ids.filter((id) => !cache.has(id));
      if (miss.length) (await loadTopics(miss)).forEach((t) => cache.set(t.id, t));
      const { pairs, toppedUp } = poolFor({ ...cfg, mode: "exam" }, ids.map((id) => cache.get(id)).filter(Boolean), true);
      const n = cfg.count === "all" ? pairs.length : Math.min(cfg.count, pairs.length);
      const a = R.$("#lxExAvail", view); if (!a) return 0;
      a.textContent = pairs.length ? `${R.plural(pairs.length, "question")} available${toppedUp ? `; topped up with other difficulties` : ""}.` : "Choose at least one topic with questions.";
      R.$("#lxExTime", view).textContent = `· ${fmtClock(Math.max(1, n) * 90)} for ${R.plural(n, "question")}`;
      R.$("[data-lxex-start]", view).disabled = !n;
      return n;
    };
    drawTopics(); avail();
    form.addEventListener("change", (e) => { if (e.target === subjSel) drawTopics(); avail(); });
    view.addEventListener("click", (e) => {
      const s = e.target.closest("[data-seg]"); if (!s || !form.contains(s)) return;
      R.$$(`[data-seg='${s.dataset.seg}']`, form).forEach((b) => { b.classList.toggle("is-on", b === s); b.setAttribute("aria-checked", String(b === s)); });
      if (s.dataset.seg === "lxexdiff") cfg.difficulty = s.dataset.value; else cfg.count = s.dataset.value === "all" ? "all" : Number(s.dataset.value);
      avail();
    });
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const ids = chosen(), topics = await loadTopics(ids);
      const { pairs } = poolFor({ ...cfg, mode: "exam" }, topics, true);
      const n = cfg.count === "all" ? pairs.length : Math.min(cfg.count, pairs.length);
      const picked = cfg.difficulty === "mixed" ? spread(pairs, n) : pairs.slice(0, n);
      if (!picked.length) { R.toast("Choose at least one topic with questions.", { icon: "info" }); return; }
      const label = subjSel.value ? R.library.subject(subjSel.value).title : "Mixed subjects";
      L().exam = { id: R.uid(), label, subject: subjSel.value || "", timed: R.$("#lxExTimed", view).checked, seconds: picked.length * 90, startedAt: now(), queue: picked.map(({ t, it }) => ({ topic: t.id, item: it.id })), answers: {}, flags: [], index: 0, done: false };
      R.save();
      examRun(view);
    });
  }

  let examTimer = null;
  async function examRun(view) {
    const x = examState();
    if (!x || x.done) return R.go("exam?source=library");
    view.innerHTML = loading("Loading your exam…");
    const topics = await loadTopics([...new Set(x.queue.map((q) => q.topic))]);
    if (!view.isConnected) return;
    x.queue = x.queue.filter((q) => findTopic(topics, q.topic)?.items.some((i) => i.id === q.item));
    if (!x.queue.length) { L().exam = null; R.save(); return R.go("exam?source=library"); }
    const get = (n) => { const q = x.queue[n], t = findTopic(topics, q.topic); return { t, it: t.items.find((i) => i.id === q.item) }; };
    const answered = (n) => x.answers[n] != null && x.answers[n] !== "";
    R.setFocusMode?.(true);
    view.innerHTML = `<div class="exam lx-exam">
      <header class="exam-head"><div class="exam-title">${icon("clipboard")}<div><b>${esc(x.label)} exam</b><small>${R.plural(x.queue.length, "question")}${x.timed ? " · timed" : " · untimed"}</small></div></div>
        <div class="exam-timer ${x.timed ? "" : "is-untimed"}" id="lxTimer" role="timer" aria-live="off">${icon("clock")}<b>${x.timed ? fmtClock(secondsLeft(x)) : "Untimed"}</b></div>
        <div class="exam-head-actions"><span class="exam-answered" id="lxAnswered"></span>${ui.btn("Submit exam", { attrs: "data-lx-submit" })}<button type="button" class="icon-btn" data-lx-exit aria-label="Save and leave the exam">${icon("x")}</button></div></header>
      <div class="exam-body"><section class="exam-q" id="lxQ" tabindex="-1" aria-live="polite"></section>
        <aside class="exam-nav"><div class="exam-nav-head"><b>Questions</b><small><i class="lg-ans"></i>Answered <i class="lg-flag"></i>Flagged</small></div><div class="qgrid" id="lxGrid"></div></aside></div></div>`;
    const drawNav = () => {
      R.$("#lxGrid", view).innerHTML = x.queue.map((_, n) => `<button type="button" class="qcell ${answered(n) ? "is-ans" : ""} ${x.flags.includes(n) ? "is-flag" : ""} ${n === x.index ? "is-cur" : ""}" data-lx-goto="${n}" aria-label="Question ${n + 1}${answered(n) ? ", answered" : ""}${x.flags.includes(n) ? ", flagged" : ""}" ${n === x.index ? 'aria-current="true"' : ""}>${n + 1}</button>`).join("");
      R.$("#lxAnswered", view).textContent = `${x.queue.filter((_, n) => answered(n)).length}/${x.queue.length} answered`;
    };
    const drawQ = () => {
      const n = x.index, { t, it } = get(n), flagged = x.flags.includes(n);
      R.$("#lxQ", view).innerHTML = `<div class="exq-top"><span class="eyebrow">Question ${n + 1} of ${x.queue.length}</span><button type="button" class="btn btn-ghost btn-sm flag-btn ${flagged ? "is-on" : ""}" data-lx-flag aria-pressed="${flagged}">${icon("flag")}<span>${flagged ? "Flagged" : "Flag for review"}</span></button></div>
        <div class="lx-qp-meta">${sourceLabel(t)}<span>${esc(t.title)}</span></div>
        <div data-lx-item>${E().itemHTML(it, null, { mode: "exam", picked: x.answers[n] ?? undefined })}</div>
        <div class="exq-nav">${ui.btn("Previous", { tone: "ghost", icon: "chevron-left", attrs: `data-lx-prev ${n === 0 ? "disabled" : ""}` })}${n + 1 < x.queue.length ? ui.btn("Next", { tone: "soft", iconRight: "chevron-right", attrs: "data-lx-next" }) : ui.btn("Review & submit", { iconRight: "check", attrs: "data-lx-submit" })}</div>`;
      R.math?.render?.(R.$("#lxQ", view));
      drawNav();
    };
    const go = (n) => { x.index = Math.max(0, Math.min(x.queue.length - 1, n)); R.save(); drawQ(); R.$("#lxQ", view).focus?.(); };
    const submit = async (auto) => {
      const open = x.queue.filter((_, n) => !answered(n)).length;
      if (!auto && open && !(await R.confirm({ title: "Submit your exam?", body: `${R.plural(open, "question is", "questions are")} unanswered. Unanswered questions score zero.`, confirmLabel: "Submit", cancelLabel: "Keep working" }))) return;
      clearInterval(examTimer); examTimer = null;
      const spent = Math.round((Date.now() - Date.parse(x.startedAt)) / 1000);
      const shim = { answers: {}, set updatedAt(v) {} };
      let xp = 0;
      const results = x.queue.map((q, n) => {
        const { t, it } = get(n), value = x.answers[n];
        const has = answered(n), correct = has ? E().grade(it, value) === true : false;
        if (has) xp += E().recordAnswer(t, shim, it, value, "exam", null)?.xp || 0;
        return { topic: q.topic, item: q.item, value: has ? value : null, correct, answered: has };
      });
      const score = results.filter((r) => r.correct).length;
      Object.assign(x, { done: true, results, score, spent, xp, finishedAt: now(), auto: !!auto });
      R.state.examHistory.push({ id: x.id, subject: x.subject ? `lib:${x.subject}` : "mixed", label: x.label, mode: "exam", source: "library", score, total: results.length, at: now(), timed: x.timed, seconds: spent, questions: results.map((r) => ({ qid: r.item, topic: r.topic, correct: r.correct })) });
      R.record({ t: "exam", mode: "exam", source: "library", libSubject: x.subject || undefined, score, total: results.length, xp: 0 });
      R.setFocusMode?.(false);
      R.save();
      R.go(`exam?source=library&result=${x.id}`);
    };
    drawQ();
    if (x.timed) {
      clearInterval(examTimer);
      examTimer = setInterval(() => {
        if (!view.isConnected) { clearInterval(examTimer); examTimer = null; return; }
        const left = secondsLeft(x), el = R.$("#lxTimer b", view);
        if (el) el.textContent = fmtClock(left);
        R.$("#lxTimer", view)?.classList.toggle("is-low", left <= 60);
        if (left === 60) R.toast("One minute left.", { icon: "clock" });
        if (left <= 0) submit(true);
      }, 1000);
      if (secondsLeft(x) <= 0) return submit(true);
    }
    view.addEventListener("click", (e) => {
      const opt = e.target.closest(".lx-opt");
      if (opt && R.$("[data-lx-item]", view)?.contains(opt)) { const { it } = get(x.index); x.answers[x.index] = it.type === "mcq" ? Number(opt.dataset.opt) : opt.dataset.opt === "true"; R.save(); drawQ(); return; }
      const g = e.target.closest("[data-lx-goto]"); if (g) return go(Number(g.dataset.lxGoto));
      if (e.target.closest("[data-lx-prev]")) return go(x.index - 1);
      if (e.target.closest("[data-lx-next]")) return go(x.index + 1);
      if (e.target.closest("[data-lx-flag]")) { const i = x.flags.indexOf(x.index); i >= 0 ? x.flags.splice(i, 1) : x.flags.push(x.index); R.save(); drawQ(); return; }
      if (e.target.closest("[data-lx-submit]")) return submit(false);
      if (e.target.closest("[data-lx-exit]")) { R.setFocusMode?.(false); R.go("exam?source=library"); }
    });
    view.addEventListener("input", (e) => { if (e.target.matches("[data-free]")) { x.answers[x.index] = e.target.value.trim(); R.save(); drawNav(); } });
    return () => { clearInterval(examTimer); examTimer = null; R.setFocusMode?.(false); };
  }

  async function examResult(view, id) {
    const x = examState();
    if (!x || x.id !== id || !x.done) { view.innerHTML = ui.empty({ icon: "clipboard", title: "Exam results not found", body: "Only your most recent built-in exam's full review is kept. Your score is in Recent exams.", action: ui.link("Back to the Exam Simulator", "exam?source=library") }); return; }
    view.innerHTML = loading("Loading results…");
    const topics = await loadTopics([...new Set(x.results.map((r) => r.topic))]);
    if (!view.isConnected) return;
    const pct = x.results.length ? Math.round((x.score / x.results.length) * 100) : 0;
    const byTopic = new Map();
    x.results.forEach((r) => { const t = findTopic(topics, r.topic); if (!t) return; const b = byTopic.get(t.id) || { t, right: 0, total: 0 }; b.total++; if (r.correct) b.right++; byTopic.set(t.id, b); });
    const weakTopics = [...byTopic.values()].filter((b) => b.right / b.total < 0.7).sort((a, b) => a.right / a.total - b.right / b.total);
    const sourceCounts = { reviewed: 0, draft: 0, ai: 0 };
    x.results.forEach((r) => { const t = findTopic(topics, r.topic); if (!t) return; if (t.ai) sourceCounts.ai++; else if (t.review?.state === "published") sourceCounts.reviewed++; else sourceCounts.draft++; });
    view.innerHTML = `${ui.header({ eyebrow: "Exam simulator", title: "Exam results", desc: `${esc(x.label)} · ${R.fmtDate(x.finishedAt, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}${x.auto ? " · submitted automatically when time ran out" : ""}` })}
      <div class="grid-12">
        ${ui.card(`<div class="readiness">${ui.ring(pct, { size: 160, stroke: 12, label: `${pct}%`, sub: "score", aria: `Score ${pct}%` })}<h2>${x.score} of ${x.results.length} correct</h2><p>${fmtClock(x.spent)} taken · +${x.xp} XP</p><p class="muted small">${[sourceCounts.reviewed && `${sourceCounts.reviewed} reviewed Recalro questions`, sourceCounts.draft && `${sourceCounts.draft} draft Recalro questions`, sourceCounts.ai && `${sourceCounts.ai} AI-generated questions`].filter(Boolean).join(" · ")}. ${NOT_OFFICIAL}</p></div>`, { cls: "span-5" })}
        ${ui.card(`${R.chart.hbars([...byTopic.values()].map((b) => ({ label: b.t.title, value: (b.right / b.total) * 100, sub: `${b.right} of ${b.total} correct` })))}`, { title: "By topic", icon: "chart", cls: "span-7" })}
        ${weakTopics.length ? ui.card(`<ul class="lx-weak">${weakTopics.map((b) => `<li><span>${icon("target")}</span><div><b>${esc(b.t.title)}</b><small>${b.right} of ${b.total} correct in this exam</small></div><a class="btn btn-soft btn-sm" href="#/app/${E().lessonRoute(b.t.id)}">Revise lesson</a><a class="btn btn-ghost btn-sm" href="#/app/practice?mode=topic&topic=${encodeURIComponent(b.t.id)}">Practise</a></li>`).join("")}</ul>`, { title: "Revise next", icon: "flag", cls: "span-12" }) : ui.card(`<p>${icon("check-circle")} You scored at least 70% on every topic. Keep it fresh with your flashcard reviews, and take the mastery check on another day to build retention.</p>`, { title: "Revise next", icon: "flag", cls: "span-12" })}
        ${ui.card(`<ol class="lx-review">${x.results.map((r, n) => { const t = findTopic(topics, r.topic), it = t?.items.find((i) => i.id === r.item); if (!it) return ""; return `<li class="${r.correct ? "is-ok" : "is-bad"}"><div class="lx-review-top"><b>Question ${n + 1}</b>${r.correct ? `<span class="lx-state is-understood">${icon("check")}Correct</span>` : r.answered ? `<span class="lx-state is-wrong">${icon("x")}Incorrect</span>` : `<span class="lx-state">${icon("info")}Not answered</span>`}${sourceLabel(t)}</div>
            <div class="lx-prompt">${E().md(it.prompt)}</div>
            <dl class="lx-cmp">${r.answered ? `<div><dt>Your answer</dt><dd>${E().answerText(it, r.value)}</dd></div>` : ""}<div class="is-right"><dt>Correct answer</dt><dd>${E().correctText(it)}</dd></div></dl>
            <details ${r.correct ? "" : "open"}><summary>Explanation</summary><div class="lx-expl">${E().md(it.explanation)}</div></details></li>`; }).join("")}</ol>`, { title: "Every question", icon: "check-circle", cls: "span-12" })}
      </div>
      <div class="sc-actions">${ui.link("New exam", "exam?source=library", { icon: "refresh" })}${ui.link("Exam readiness", x.subject ? `readiness?subject=lib:${x.subject}` : "readiness", { tone: "soft", icon: "gauge" })}</div>`;
    R.math?.render?.(view);
  }

  function exam(view, ctx, opts = {}) {
    view.innerHTML = loading("Loading the exam simulator…");
    R.library.load().catch(() => null).then(() => {
      if (!view.isConnected) return;
      if (ctx.query.result) return examResult(view, ctx.query.result);
      const x = examState();
      if (x && !x.done) return examRun(view);
      examSetup(view, ctx, opts);
    });
  }
  /* Leaving mid-exam: the exam is saved; a timed exam's clock keeps running. */
  function examLeave() {
    const x = examState();
    if (!x || x.done) return true;
    clearInterval(examTimer); examTimer = null; R.setFocusMode?.(false);
    R.toast(x.timed ? "Exam saved. The timer keeps running: resume from the Exam Simulator." : "Exam saved. Resume any time from the Exam Simulator.", { icon: "clock" });
    return true;
  }

  /* ======================= EXAM READINESS ======================= */
  /* Per topic, from answers only. Opening or reading a lesson contributes nothing. */
  function topicReadiness(id, topic) {
    const p = E().topicProgress(id, topic);
    const ans = E().evidence(id).filter((a) => a.t === "learn");
    const indep = ans.filter((a) => !a.assisted && !a.repeat).slice(-20);
    const accuracy = indep.length ? indep.filter((a) => a.correct).length / indep.length : null;
    // A couple of lucky answers shouldn't look like readiness: accuracy counts fully from 5 independent answers.
    const confidence = Math.min(1, indep.length / 5);
    const latest = p.lastAssess ? p.lastAssess.score / Math.max(1, p.lastAssess.total) : null;
    const retention = { mastered: 1, retained: 0.8, understood: 0.4 }[p.state] || 0;
    const fresh = p.stale ? 0.6 : 1;
    const weakPenalty = Math.min(0.3, p.weak.length * 0.1);
    const studied = ans.length > 0 || p.assessments.length > 0;
    const score = studied ? Math.max(0, Math.min(1, (0.35 * (latest ?? 0) + 0.35 * (accuracy ?? 0) * confidence + 0.3 * retention) * fresh - weakPenalty)) : 0;
    return { id, p, accuracy, latest, retention, weak: p.weak, studied, score, answers: indep.length };
  }
  function scopeFor(key) {
    if (key.startsWith("course:")) {
      const c = R.library.course(key.slice(7)); if (!c) return null;
      return { key, kind: "course", title: c.code ? `${c.code} · ${c.title}` : c.title, course: c, units: c.units.map((u) => ({ title: u.title, topics: u.topics.filter((id) => R.library.topicSummary(id)) })), pastqCourse: c.pastqCourse || null };
    }
    const sid = key.slice(4), s = R.library.subject(sid); if (!s) return null;
    return { key, kind: "subject", title: s.title, subject: sid, units: s.modules.filter((m) => m.topics.length).map((m) => ({ title: m.title, topics: m.topics })) };
  }
  function computeReadiness(scope) {
    const topicIds = [...new Set(scope.units.flatMap((u) => u.topics))];
    const per = new Map(topicIds.map((id) => [id, topicReadiness(id)]));
    const unitScores = scope.units.map((u) => ({ ...u, covered: u.topics.length > 0, score: u.topics.length ? u.topics.reduce((s, id) => s + per.get(id).score, 0) / u.topics.length : 0 }));
    const coveredUnits = unitScores.filter((u) => u.covered).length;
    const syllabusCoverage = scope.units.length ? coveredUnits / scope.units.length : 0;
    const studied = [...per.values()].filter((r) => r.studied);
    const indepAll = studied.reduce((s, r) => s + r.answers, 0);
    const accuracy = indepAll ? studied.reduce((s, r) => s + (r.accuracy ?? 0) * r.answers, 0) / indepAll : null;
    const assessed = studied.filter((r) => r.latest != null);
    const mastery = assessed.length ? assessed.reduce((s, r) => s + r.latest, 0) / assessed.length : null;
    const retained = studied.filter((r) => r.retention >= 0.8).length;
    const weak = [...new Set(studied.flatMap((r) => r.weak))];
    const subjOf = (a) => a.libSubject === scope.subject || topicIds.includes(a.topic);
    const days = R.series(14).filter((d) => R.activityOn(d.key).some((a) => (a.t === "learn" || a.t === "lesson") && subjOf(a))).length;
    const consistency = days / 14;
    let pastq = null;
    if (scope.pastqCourse) { const lg = R.state.activity.filter((a) => a.t === "pastq" && a.course === scope.pastqCourse && !a.repeat).slice(-40); if (lg.length >= 10) pastq = lg.filter((a) => a.correct).length / lg.length; }
    // Uncovered units count as zero: the score can never claim readiness for syllabus Recalro doesn't teach.
    const topicPart = unitScores.length ? unitScores.reduce((s, u) => s + u.score, 0) / unitScores.length : 0;
    const score = pastq == null ? topicPart * 0.9 + consistency * 0.1 * syllabusCoverage : topicPart * 0.75 + pastq * 0.15 * syllabusCoverage + consistency * 0.1 * syllabusCoverage;
    return { score: Math.round(score * 100), per, unitScores, topicIds, studied: studied.length, accuracy, mastery, retained, weak, consistency, days, pastq, syllabusCoverage, coveredUnits, enough: indepAll >= 5 };
  }
  const PART_LABELS = { studied: "Topics studied", accuracy: "Independent accuracy", mastery: "Mastery checks", retention: "Retention", consistency: "Revision consistency", pastq: "Past questions", weak: "Weak concepts" };
  function partsOf(r) {
    return { studied: r.topicIds.length ? Math.round((r.studied / r.topicIds.length) * 100) : 0, accuracy: r.accuracy == null ? null : Math.round(r.accuracy * 100), mastery: r.mastery == null ? null : Math.round(r.mastery * 100), retention: r.studied ? Math.round((r.retained / r.studied) * 100) : 0, consistency: Math.round(r.consistency * 100), pastq: r.pastq == null ? null : Math.round(r.pastq * 100), weak: r.weak.length };
  }
  /* Remember the previous distinct result so the page can explain what moved the score. */
  function changeSince(scope, r) {
    const store = (L().readiness = L().readiness || {});
    const parts = partsOf(r), cur = store[scope.key]?.cur;
    if (!cur || cur.score !== r.score || JSON.stringify(cur.parts) !== JSON.stringify(parts)) { store[scope.key] = { prev: cur || null, cur: { score: r.score, parts, at: now() } }; R.save(); }
    const prev = store[scope.key].prev;
    if (!prev) return null;
    const moves = Object.keys(PART_LABELS).map((k) => [k, (parts[k] ?? 0) - (prev.parts[k] ?? 0)]).filter(([, d]) => d !== 0).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]));
    return { delta: r.score - prev.score, at: prev.at, moves };
  }
  function recommendationsFor(scope, r) {
    const out = [];
    const weakList = E().weakConcepts().filter((w) => r.topicIds.includes(w.topic));
    weakList.slice(0, 2).forEach((w) => out.push({ icon: "target", title: `Fix a weak concept: ${w.title}`, body: `Missed ${w.errors} of your last ${w.attempts} answers in ${w.topicTitle}.`, href: `#/app/practice?mode=weak${scope.subject ? `&subject=${scope.subject}` : ""}`, label: "Practise it" }));
    for (const [id, t] of r.per) {
      if (out.length >= 6) break;
      const title = R.library.topicSummary(id)?.title || id;
      if (!t.p.passes.length && (t.p.state === "completed" || t.studied)) out.push({ icon: "check-circle", title: `${t.p.state === "completed" ? "Take" : "Finish the lesson and take"} the mastery check: ${title}`, body: "Passing it (80% or more, no hints) is what shows you understand it. Practice answers alone don't.", href: `#/app/learn/topic/${id}`, label: "Open" });
      else if (t.p.state === "understood" && t.p.lastAt && Date.now() - Date.parse(t.p.lastAt) > 0.8 * DAY) out.push({ icon: "brain", title: `Retest ${title}`, body: "Answering correctly on a later day shows it has stuck. That raises your retention.", href: `#/app/practice?mode=topic&topic=${encodeURIComponent(id)}`, label: "Practise" });
      else if (t.p.stale) out.push({ icon: "refresh", title: `Refresh ${title}`, body: "It's been over a month. A short practice round keeps it from fading.", href: `#/app/practice?mode=topic&topic=${encodeURIComponent(id)}`, label: "Practise" });
    }
    for (const [id, t] of r.per) { if (out.length >= 6) break; if (!t.studied) out.push({ icon: "play", title: `Start ${R.library.topicSummary(id)?.title || id}`, body: "Not studied yet. It counts as zero until you answer questions on it.", href: `#/app/learn/lesson/${id}`, label: "Start" }); }
    r.unitScores.filter((u) => !u.covered).slice(0, 2).forEach((u) => out.push({ icon: "info", title: `Not covered by Recalro lessons: ${u.title}`, body: "Study it from your course materials, or ask Recalro AI to teach it (AI lessons don't count towards this score).", href: `#/app/learn/search?q=${encodeURIComponent(u.title)}`, label: "Search" }));
    return out;
  }
  function readiness(view, key, { subjectOptions }) {
    view.innerHTML = loading("Working out your readiness…");
    R.library.load().then(() => {
      if (!view.isConnected) return;
      const scope = scopeFor(key);
      if (!scope) { view.innerHTML = ui.empty({ icon: "gauge", title: "Nothing to measure here yet", body: "This subject or course has no published lessons.", action: ui.link("Go to Learn", "learn") }); return; }
      const r = computeReadiness(scope), parts = partsOf(r), ch = changeSince(scope, r), recs = recommendationsFor(scope, r);
      const label = r.score >= 80 ? "Well prepared" : r.score >= 60 ? "Building confidence" : r.score >= 35 ? "Getting started" : "Early days";
      const bars = [
        ["studied", `${r.studied} of ${R.plural(r.topicIds.length, "topic")} answered on`],
        ["accuracy", r.accuracy == null ? "No independent answers yet" : "Unhinted answers, last 20 per topic"],
        ["mastery", r.mastery == null ? "No mastery checks taken" : "Latest mastery check per topic"],
        ["retention", "Topics still answered well on a later day"],
        ["consistency", `${R.plural(r.days, "day")} with practice in the last 2 weeks`],
        ...(scope.pastqCourse ? [["pastq", r.pastq == null ? "Answer at least 10 past questions" : "Recent past-question accuracy"]] : []),
      ];
      view.innerHTML = `${ui.header({ eyebrow: "Insights", title: "Exam readiness", desc: "A transparent snapshot of your preparation from your answers, not a prediction of your result.", actions: subjectOptions })}
        <div class="grid-12">
          ${ui.card(`<div class="readiness">${ui.ring(r.score, { size: 180, stroke: 14, label: `${r.score}%`, sub: "estimated", aria: `Estimated readiness ${r.score}%` })}<h2>${label}</h2><p>${esc(scope.title)}</p>
            ${ch && ch.delta ? `<p class="lx-delta ${ch.delta > 0 ? "is-up" : "is-down"}">${icon(ch.delta > 0 ? "arrow-up" : "arrow-down")}${ch.delta > 0 ? "+" : ""}${ch.delta}% since ${R.relTime(ch.at)}${ch.moves.length ? `: ${ch.moves.slice(0, 2).map(([k, d]) => k === "weak" ? `${Math.abs(d)} ${d > 0 ? "more" : "fewer"} weak ${Math.abs(d) === 1 ? "concept" : "concepts"}` : `${PART_LABELS[k].toLowerCase()} ${d > 0 ? "up" : "down"} ${Math.abs(d)}%`).join(", ")}` : ""}</p>` : ""}
            ${r.enough ? "" : `<p class="note-warn">${icon("info")}Limited data: answer at least 5 questions without hints in this ${scope.kind} for a meaningful estimate. Reading lessons doesn't change this score.</p>`}</div>`, { cls: "span-5" })}
          ${ui.card(`${R.chart.hbars(bars.map(([k, sub]) => ({ label: PART_LABELS[k], value: parts[k] ?? 0, sub })))}
            <p class="chart-note">Each topic scores 35% latest mastery check + 35% independent accuracy (full weight from 5 unhinted answers) + 30% retention, less 10% per weak concept. Topics you haven't answered on count as zero. ${scope.pastqCourse ? "Past questions add 15% and revision consistency 10% once you have enough answers." : "Revision consistency adds 10%."}</p>
            ${r.weak.length ? `<p class="lx-weak-line">${icon("flag")}<span>${R.plural(r.weak.length, "weak concept")} lowering your score.</span></p>` : ""}`, { title: "What it's made of", icon: "gauge", cls: "span-7" })}
          ${ui.card(`<p class="lx-coverage"><b>${r.coveredUnits} of ${R.plural(scope.units.length, scope.kind === "course" ? "unit" : "module")}</b> ${scope.kind === "course" ? `of ${esc(scope.course.code)} ${r.coveredUnits === 1 ? "has" : "have"} Recalro lessons.` : "available."} ${scope.kind === "course" && r.coveredUnits < scope.units.length ? `This score only reflects the covered units. Uncovered units count as zero, so it can't reach 100% until you can be tested on them. ${esc(scope.course.outlineNote || "")}` : scope.kind === "subject" ? `It covers Recalro's ${R.plural(r.topicIds.length, "lesson")} in ${esc(scope.title)}, not your full course syllabus.` : ""}</p>
            <ul class="lx-units-mini">${r.unitScores.map((u) => `<li class="${u.covered ? "" : "is-off"}"><span>${esc(u.title)}</span>${u.covered ? ui.progress(Math.round(u.score * 100), { label: `${u.title}: ${Math.round(u.score * 100)}%` }) : `<small>Not covered</small>`}</li>`).join("")}</ul>`, { title: "Syllabus coverage", icon: "map", cls: "span-12" })}
          ${ui.card(recs.length ? `<ul class="lx-recs">${recs.map((x) => `<li><span class="rec-icon">${icon(x.icon)}</span><div><b>${esc(x.title)}</b><small>${esc(x.body)}</small></div><a class="btn btn-soft btn-sm" href="${x.href}">${esc(x.label)}</a></li>`).join("")}</ul>` : `<p>${icon("check-circle")} Nothing urgent. Keep up your flashcard reviews and retake mastery checks on new days.</p>`, { title: "What to do next", icon: "flag", cls: "span-12" })}
        </div>`;
      R.$("#rdSubject", view)?.addEventListener("change", (e) => R.go(`readiness?subject=${encodeURIComponent(e.target.value)}`));
    }).catch(() => { if (view.isConnected) view.innerHTML = ui.empty({ icon: "refresh", title: "Couldn't load the library", body: "Check your connection and try again.", action: ui.link("Try again", "readiness") }); });
  }
  /* Options for the readiness subject picker: library subjects and courses that have lessons. */
  function readinessOptions(selected) {
    if (!R.library.ready()) return "";
    const subs = subjectsWithLessons().map((s) => [`lib:${s.id}`, s.title]);
    const courses = (R.library.index().courses || []).filter((c) => c.units.some((u) => u.topics.some((id) => R.library.topicSummary(id)))).map((c) => [`course:${c.id}`, `${c.code || c.title} (course)`]);
    if (!subs.length && !courses.length) return "";
    return `<optgroup label="Recalro lessons">${[...courses, ...subs].map(([v, l]) => `<option value="${v}" ${v === selected ? "selected" : ""}>${esc(l)}</option>`).join("")}</optgroup>`;
  }
  /* Which library scope to show by default: the one with the most recent lesson activity. */
  function defaultReadinessKey() {
    const last = [...R.state.activity].reverse().find((a) => (a.t === "learn" || a.t === "lesson") && a.libSubject && a.libSubject !== "ai-lessons" && R.library.subject(a.libSubject));
    return last ? `lib:${last.libSubject}` : subjectsWithLessons()[0] ? `lib:${subjectsWithLessons()[0].id}` : null;
  }

  R.learnPractice = { practice, exam, examLeave, readiness, readinessOptions, defaultReadinessKey, _test: { topicReadiness, computeReadiness, poolFor, difficultyOf, spread } };
})();
