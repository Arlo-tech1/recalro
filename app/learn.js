/* ==========================================================================
   Learn: library home, learning search, subject roadmaps, course maps, topic
   pages, the guided lesson player and AI "Teach me" sessions.

   Routes  #/app/learn                      home + search box
           #/app/learn/search?q=…           grouped results + best topic
           #/app/learn/subject/<id>         subject roadmap
           #/app/learn/course/<id>          course map (e.g. GST 118)
           #/app/learn/topic/<id>           topic overview + progress
           #/app/learn/lesson/<id>[?step=n|block=n|item=id]   guided lesson
           #/app/learn/ai/<id>              AI-generated session (same player)

   Progress lives in R.state.learn (sessions, AI lessons) and in the activity log:
     {t:"lesson", kind:"start"|"complete"|"assess", topic, …}
     {t:"learn",  kind:"check"|"practice"|"assess", topic, item, concepts, correct, assisted, repeat}
   Understanding and mastery are DERIVED from answers, never from reading or clicking.
   ========================================================================== */
(function () {
  "use strict";
  const R = window.R, ui = R.ui, esc = R.esc, icon = R.icon, C = R.content;
  C.minutes.learn = 1.5; C.minutes.lesson = 0;
  const HOUR = 36e5, DAY = 864e5, RETAIN_GAP = 20 * HOUR, PASS = 0.8;
  const KEYS = ["A", "B", "C", "D", "E", "F"];
  const now = () => new Date().toISOString();
  const L = () => { const s = (R.state.learn = R.state.learn || {}); s.sessions = s.sessions || {}; s.ai = s.ai || {}; return s; };
  const shuffle = (a) => { const x = [...a]; for (let i = x.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [x[i], x[j]] = [x[j], x[i]]; } return x; };
  /* Markdown + maths. mdi() is the inline variant for prompts, options and short strings. */
  const md = (s) => (s ? R.md(String(s)) : "");
  const mdi = (s) => { const h = md(s).trim(); const m = h.match(/^<p>([\s\S]*)<\/p>$/); return m && !m[1].includes("<p>") ? m[1] : h; };
  const searchBox = (value = "", { big = false, id = "learnQ", autofocus = false } = {}) => `<form class="lx-search ${big ? "is-big" : ""}" data-search role="search">
      <label class="sr-only" for="${id}">Search topics, concepts, formulas and course codes</label>
      ${icon("search")}<input id="${id}" name="q" type="search" enterkeyhint="search" autocomplete="off" placeholder="What do you want to learn? e.g. Newton's second law" value="${esc(value)}" ${autofocus ? "autofocus" : ""}>
      <button type="submit" class="btn btn-primary">Search</button></form>`;
  const reviewBadge = (t) => {
    const st = t?.review?.state || "published";
    if (t?.ai) return `<span class="lx-badge is-ai">${icon("sparkles")}AI-generated · not reviewed</span>`;
    if (st === "published") return `<span class="lx-badge is-ok">${icon("check-circle")}Reviewed lesson</span>`;
    return `<span class="lx-badge is-draft" data-tip="Visible only in the local preview build. Not shown to students until an academic reviewer approves it.">${icon("info")}${esc(R.library.reviewLabel(st))}</span>`;
  };
  const tutorHref = (ask) => `#/app/tutor?new=1&ask=${encodeURIComponent(ask)}`;
  const libraryLoading = () => `<div class="pq-loading" role="status"><span class="pq-skel"></span><span class="pq-skel"></span><span class="pq-skel short"></span><span class="sr-only">Loading the library…</span></div>`;

  /* ---------------- Topic access (library lessons and saved AI sessions) ---------------- */
  async function getTopic(kind, id) {
    if (kind === "ai") { const a = L().ai[id]; return a ? a.topic : null; }
    return R.library.topic(id);
  }
  const topicTitle = (id) => L().ai[id]?.title || R.library.topicSummary(id)?.title || id;
  const topicRoute = (id) => (L().ai[id] ? `learn/ai/${id}` : `learn/topic/${id}`);
  const lessonRoute = (id) => (L().ai[id] ? `learn/ai/${id}` : `learn/lesson/${id}`);

  /* ---------------- Evidence and derived progress ---------------- */
  const evidence = (topicId) => R.state.activity.filter((a) => (a.t === "learn" || a.t === "lesson") && a.topic === topicId);
  function conceptStats(conceptId, list = R.state.activity) {
    const tries = list.filter((a) => a.t === "learn" && (a.concepts || []).includes(conceptId));
    const recent = tries.slice(-8), errors = recent.filter((a) => !a.correct).length;
    const last = recent[recent.length - 1];
    const weak = recent.length >= 1 && errors >= 1 && (errors / recent.length >= 0.5 || (last && !last.correct && errors / recent.length >= 0.34));
    const independent = tries.filter((a) => a.correct && !a.assisted).length;
    return { attempts: tries.length, recent: recent.length, errors, weak, independent, last };
  }
  /* Stages, strongest last:
       new → viewed (opened) → completed (worked through) → understood (passed the mastery
       check, ≥80%, no hints) → retained (correct, unassisted answers on a later day) →
       mastered (passed the mastery check on two days ≥20h apart, latest pass, no weak concept).
     Reading or clicking alone never goes past "completed". */
  function topicProgress(topicId, topic) {
    const ev = evidence(topicId), sess = L().sessions[topicId];
    const assessments = ev.filter((a) => a.t === "lesson" && a.kind === "assess");
    const passes = assessments.filter((a) => a.passed);
    const firstPass = passes[0] ? Date.parse(passes[0].at) : null;
    const later = firstPass ? ev.filter((a) => a.t === "learn" && Date.parse(a.at) - firstPass >= RETAIN_GAP) : [];
    const laterOk = later.filter((a) => a.correct && !a.assisted).length;
    const retained = !!firstPass && ((later.length >= 3 && laterOk / later.length >= 0.7) || passes.some((p) => Date.parse(p.at) - firstPass >= RETAIN_GAP));
    const conceptIds = topic ? topic.concepts.map((c) => c.id) : [...new Set(ev.flatMap((a) => a.concepts || []))];
    const weak = conceptIds.filter((c) => conceptStats(c, ev).weak);
    const lastAssess = assessments[assessments.length - 1] || null;
    const passDays = passes.length >= 2 && Date.parse(passes[passes.length - 1].at) - firstPass >= RETAIN_GAP;
    const mastered = passDays && lastAssess?.passed && !weak.length;
    const lastAt = ev.length ? ev[ev.length - 1].at : sess?.updatedAt || null;
    const state = mastered ? "mastered" : retained ? "retained" : passes.length ? "understood" : sess?.completedAt ? "completed" : sess ? "viewed" : "new";
    const stale = (state === "mastered" || state === "retained") && lastAt && Date.now() - Date.parse(lastAt) > 30 * DAY;
    const best = assessments.length ? Math.max(...assessments.map((a) => a.score / a.total)) : null;
    return { state, assessments, passes, lastAssess, best, weak, sess, lastAt, stale, answered: ev.filter((a) => a.t === "learn").length };
  }
  const STATE = {
    new: { label: "Not started", tone: "neutral", icon: "book", next: "Start the lesson to begin." },
    viewed: { label: "In progress", tone: "teal", icon: "play", next: "Continue where you left off." },
    completed: { label: "Completed", tone: "teal", icon: "check", next: "Take the mastery check to show you understand it." },
    understood: { label: "Understood", tone: "good", icon: "bulb", next: "Come back tomorrow: answering correctly on a later day shows it has stuck." },
    retained: { label: "Retained", tone: "good", icon: "brain", next: "Pass the mastery check again on another day to master it." },
    mastered: { label: "Mastered", tone: "good", icon: "award", next: "Keep it fresh with your flashcard reviews." },
  };
  const statePill = (p) => `<span class="lx-state is-${p.state}">${icon(STATE[p.state].icon)}${STATE[p.state].label}${p.stale ? " · due for review" : ""}</span>`;

  function weakConcepts() {
    const ids = new Set();
    R.state.activity.forEach((a) => { if (a.t === "learn") (a.concepts || []).forEach((c) => ids.add(c)); });
    const out = [];
    ids.forEach((id) => {
      const st = conceptStats(id);
      if (!st.weak) return;
      const last = st.last, topicId = last?.topic, meta = R.library.index()?.concepts?.[id];
      const aiTopic = L().ai[topicId]?.topic, aiConcept = aiTopic?.concepts.find((c) => c.id === id);
      if (!meta && !aiConcept) return;
      out.push({ id, title: meta?.title || aiConcept?.title || id, topic: topicId, topicTitle: topicTitle(topicId), errors: st.errors, attempts: st.recent, at: last.at });
    });
    return out.sort((a, b) => b.at.localeCompare(a.at));
  }
  function continueList() {
    return Object.values(L().sessions).filter((s) => L().ai[s.key] || R.library.topicSummary(s.key))
      .map((s) => ({ s, p: topicProgress(s.key) })).filter((x) => x.p.state !== "mastered").sort((a, b) => (b.s.updatedAt || "").localeCompare(a.s.updatedAt || ""));
  }

  /* ---------------- Session state ---------------- */
  function getSession(topic, create) {
    const all = L().sessions;
    if (all[topic.id] || !create) return all[topic.id] || null;
    const s = { key: topic.id, kind: topic.ai ? "ai" : "lesson", step: 0, level: "standard", answers: {}, similar: {}, assess: null, history: [], startedAt: now(), updatedAt: now() };
    all[topic.id] = s;
    R.record({ t: "lesson", kind: "start", topic: topic.id, libSubject: topic.subject, ai: !!topic.ai, xp: 0 });
    return s;
  }
  const touch = (s) => { s.updatedAt = now(); R.save(); };

  /* ---------------- Grading ---------------- */
  const parseNum = (v) => { const m = String(v ?? "").replace(/,/g, "").replace(/\s+/g, "").replace(/[×x]10\^?(-?\d+)/i, "e$1").match(/^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?/i); return m ? Number(m[0]) : null; };
  const normText = (v) => String(v ?? "").toLowerCase().normalize("NFKD").replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();
  function grade(item, value) {
    if (value === null || value === undefined || value === "") return null;
    if (item.type === "mcq") return Number(value) === item.answer;
    if (item.type === "truefalse") return (value === true || value === "true") === item.answer;
    if (item.type === "numeric") { const x = parseNum(value); if (x === null || !Number.isFinite(x)) return null; const tol = item.tolerance ?? Math.max(1e-9, Math.abs(item.answer) * 0.01); return Math.abs(x - item.answer) <= tol + 1e-9; }
    if (item.type === "text") { const n = normText(value); return n ? (item.accept || []).some((a) => normText(a) === n) : null; }
    return null;
  }
  const answerText = (item, value) => {
    if (item.type === "mcq") return item.options[Number(value)] != null ? `<b>${KEYS[Number(value)]}</b> ${mdi(item.options[Number(value)])}` : "—";
    if (item.type === "truefalse") return value === true || value === "true" ? "True" : "False";
    return `${esc(String(value))}${item.unit ? ` ${esc(item.unit)}` : ""}`;
  };
  const correctText = (item) => item.type === "mcq" ? `<b>${KEYS[item.answer]}</b> ${mdi(item.options[item.answer])}` : item.type === "truefalse" ? (item.answer ? "True" : "False") : item.type === "numeric" ? `${mdi(String(item.answer))}${item.unit ? ` ${esc(item.unit)}` : ""}` : esc(item.accept[0]);

  function recordAnswer(topic, sess, item, value, kind, anchor) {
    const correct = grade(item, value) === true;
    const st = (sess.answers[item.id] = sess.answers[item.id] || { tries: [], hint: false });
    const assisted = !!st.hint;
    const repeat = R.state.activity.some((a) => a.t === "learn" && a.item === item.id && R.dayKey(a.at) === R.dayKey());
    const xp = repeat ? 0 : correct ? (assisted ? 5 : C.xp.answerCorrect) : C.xp.answerWrong;
    st.tries.push({ value, correct, assisted, at: now() });
    sess.updatedAt = now();
    return R.record({ t: "learn", kind, topic: topic.id, item: item.id, concepts: item.concepts, correct, assisted, repeat, xp, libSubject: topic.subject, ai: !!topic.ai }, anchor);
  }

  /* ---------------- Lesson structure ---------------- */
  const STAGES = [["intro", "Intro"], ["learn", "Learn"], ["worked", "Examples"], ["practice", "Practice"], ["assess", "Mastery"], ["revise", "Revise"]];
  const stageOf = (type) => (type === "intro" || type === "prereq" ? "intro" : type === "explain" || type === "check" || type === "visual" ? "learn" : type);
  function buildSteps(topic) {
    const items = new Map(topic.items.map((i) => [i.id, i])), out = [];
    topic.lesson.blocks.forEach((b, bi) => {
      if (b.type === "practice") { const ids = (b.items || []).filter((id) => items.has(id)); ids.forEach((id, k) => out.push({ type: "practice", block: bi, item: id, label: `Practice ${k + 1} of ${ids.length}` })); }
      else if (b.type === "prereq" && !(topic.prerequisites || []).length && !b.note) return;
      else out.push({ type: b.type, block: bi, item: b.item, label: b.type === "intro" ? "Introduction" : b.type === "prereq" ? "Before you start" : b.type === "check" ? "Quick check" : b.type === "assess" ? "Mastery check" : b.type === "revise" ? "Revise and save" : b.title || (b.type === "worked" ? "Worked example" : b.type === "visual" ? "Explore" : "Explanation") });
    });
    return out;
  }

  /* ---------------- Item card ---------------- */
  function itemHTML(item, st, { mode = "learn", picked } = {}) {
    const tries = st?.tries || [], done = mode === "learn" && tries.length > 0, last = tries[tries.length - 1];
    const choice = done ? last.value : picked;
    let input = "";
    if (item.type === "mcq" || item.type === "truefalse") {
      const opts = item.type === "mcq" ? item.options.map((o, i) => [String(i), `<b class="lx-key">${KEYS[i]}</b><span>${mdi(o)}</span>`]) : [["true", "<span>True</span>"], ["false", "<span>False</span>"]];
      input = `<div class="lx-opts ${item.type === "truefalse" ? "is-tf" : ""}" role="radiogroup" aria-label="Answer options">${opts.map(([v, html]) => {
        const isPicked = choice !== undefined && String(choice) === v;
        const isRight = done && (item.type === "mcq" ? Number(v) === item.answer : (v === "true") === item.answer);
        const cls = done ? (isRight ? "is-right" : isPicked ? "is-wrong" : "is-dim") : isPicked ? "is-picked" : "";
        return `<button type="button" class="lx-opt ${cls}" role="radio" aria-checked="${isPicked}" data-opt="${v}" ${done ? "disabled" : ""}>${html}${done && isRight ? icon("check") : done && isPicked ? icon("x") : ""}</button>`;
      }).join("")}</div>`;
    } else {
      input = `<div class="lx-free"><input class="lx-input" data-free type="text" ${item.type === "numeric" ? 'inputmode="decimal"' : 'autocapitalize="off"'} autocomplete="off" aria-label="Your answer" placeholder="${item.type === "numeric" ? "Enter a number" : "Type your answer"}" value="${esc(choice ?? "")}" ${done ? "disabled" : ""}>${item.unit ? `<span class="lx-unit">${esc(item.unit)}</span>` : ""}</div>`;
    }
    const hintOpen = st?.hint && item.hint;
    let foot = "";
    if (mode === "learn" && !done) foot = `<div class="lx-item-actions"><button type="button" class="btn btn-primary" data-check>${icon("check")}<span>Check answer</span></button>${item.hint ? `<button type="button" class="btn btn-ghost" data-hint ${hintOpen ? "disabled" : ""}>${icon("bulb")}<span>${hintOpen ? "Hint shown" : "Hint"}</span></button>` : ""}</div>`;
    let fb = "";
    if (done) {
      const ok = last.correct;
      fb = `<div class="lx-fb ${ok ? "is-good" : "is-bad"}" role="status">
        <h4>${icon(ok ? "check-circle" : "bulb")}<span>${ok ? (last.assisted ? "Correct, with a hint" : "Correct!") : "Not quite. Here's why."}</span></h4>
        ${ok ? "" : `<dl class="lx-cmp"><div><dt>Your answer</dt><dd>${answerText(item, last.value)}</dd></div><div class="is-right"><dt>Correct answer</dt><dd>${correctText(item)}</dd></div></dl>`}
        <div class="lx-expl">${md(item.explanation)}</div>
        ${ok && last.assisted ? `<p class="lx-note">${icon("info")}Hinted answers count as practice, not as independent evidence of understanding.</p>` : ""}
      </div>`;
    }
    return `<div class="lx-item" data-item="${esc(item.id)}">
      <div class="lx-prompt">${md(item.prompt)}</div>${input}
      ${hintOpen ? `<p class="lx-hint">${icon("bulb")}<span>${mdi(item.hint)}</span></p>` : ""}
      <p class="lx-err" data-err hidden></p>${foot}${fb}</div>`;
  }
  const readValue = (box, item) => {
    if (item.type === "mcq" || item.type === "truefalse") { const p = box.querySelector(".lx-opt[aria-checked='true']"); return p ? (item.type === "mcq" ? Number(p.dataset.opt) : p.dataset.opt === "true") : null; }
    const v = box.querySelector("[data-free]")?.value.trim();
    return v ? v : null;
  };

  /* Similar question after a wrong answer: same concept, not yet used in this session.
     Check/practice items first; assessment items only if the pool can spare them. */
  function similarFor(topic, sess, item) {
    const used = new Set([...Object.keys(sess.answers), ...Object.values(sess.similar || {})]);
    const share = (x) => x.concepts.some((c) => item.concepts.includes(c));
    const fresh = topic.items.filter((x) => x.id !== item.id && !used.has(x.id));
    const assessBlock = topic.lesson.blocks.find((b) => b.type === "assess");
    const assessFree = topic.items.filter((x) => x.use === "assess").length - (assessBlock?.count || 0);
    const usedAssess = Object.values(sess.similar || {}).filter((id) => topic.items.find((x) => x.id === id)?.use === "assess").length;
    const pick = fresh.find((x) => x.use !== "assess" && share(x)) || (assessFree - usedAssess > 0 ? fresh.find((x) => x.use === "assess" && share(x)) : null);
    return pick || null;
  }

  /* ---------------- Flashcards and vault ---------------- */
  const VAULT_MAP = { formula: "formula", law: "law", principle: "law", definition: "definition", date: "date", constant: "formula", unit: "definition" };
  function ensureUserSubject(topic) {
    const libId = topic.ai ? "ai-lessons" : topic.subject;
    const libS = topic.ai ? null : R.library.subject(topic.subject);
    let s = R.state.subjects.find((x) => x.librarySubject === libId);
    if (!s) { s = { id: `s-lib-${libId}`, name: topic.ai ? "AI lessons" : libS?.title || topic.subject, field: "Recalro lessons", librarySubject: libId, modules: [] }; R.state.subjects.push(s); }
    const modKey = topic.ai ? topic.id : topic.module;
    let m = s.modules.find((x) => x.libraryModule === modKey);
    if (!m) { const libM = libS?.modules.find((x) => x.id === topic.module); m = { id: `m-lib-${modKey.replace(/[^a-z0-9]+/gi, "-")}`, name: topic.ai ? topic.title.slice(0, 60) : libM?.title || topic.title, libraryModule: modKey }; s.modules.push(m); }
    return { subject: s.id, module: m.id };
  }
  const cardsSaved = (topic) => (topic.flashcards || []).filter((c) => R.state.customCards.some((x) => x.id === `lib-${c.id}`)).length;
  const vaultSaved = (topic) => (topic.vault || []).filter((v) => R.state.savedVault.some((x) => x.id === `lib-${v.id}`)).length;
  function saveCards(topic, anchor) {
    const target = ensureUserSubject(topic);
    let added = 0;
    for (const c of topic.flashcards || []) {
      if (R.state.customCards.some((x) => x.id === `lib-${c.id}`)) continue;
      R.state.customCards.push({ id: `lib-${c.id}`, subject: target.subject, module: target.module, front: c.front, back: c.back, source: topic.ai ? "ai-lesson" : "library", topic: topic.id, concept: c.concept });
      added++;
    }
    R.save(); R.emit("change");
    R.toast(added ? `${R.plural(added, "flashcard")} added to your review deck.` : "These flashcards are already in your deck.", { icon: "cards" });
    if (added && anchor) R.burst?.(anchor, { count: 10, spread: 50 });
    return added;
  }
  function saveVault(topic, anchor) {
    let added = 0;
    for (const v of topic.vault || []) {
      if (R.state.savedVault.some((x) => x.id === `lib-${v.id}`)) continue;
      R.state.savedVault.push({ id: `lib-${v.id}`, title: v.name, category: VAULT_MAP[v.category] || "note", detail: `${v.formula ? `$${v.formula}$\n` : ""}${v.explanation}${v.example ? `\nExample: ${v.example}` : ""}`, subject: "", source: topic.ai ? "ai-lesson" : "library", topic: topic.id });
      added++;
    }
    if (added) R.record({ t: "vault", xp: C.xp.vault, topic: topic.id }, anchor);
    else R.save();
    R.toast(added ? `${R.plural(added, "entry", "entries")} saved to your Knowledge Vault.` : "Already in your Knowledge Vault.", { icon: "bookmark" });
    return added;
  }

  /* ---------------- AI "Teach me" ---------------- */
  async function authHeaders() { await window.RecalroAuth?.ready; const token = window.RecalroAuth?.accessToken?.(); if (!token) throw Object.assign(new Error("Sign in to use Recalro AI."), { status: 401 }); return { Authorization: `Bearer ${token}` }; }
  const slug = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "core";
  /* Convert the /api/teach response into the same topic shape reviewed lessons use. */
  function fromAI(id, query, raw, level) {
    const concepts = new Map();
    const cid = (name) => { const k = slug(name || raw.title); if (!concepts.has(k)) concepts.set(k, { id: `${id}.c.${k}`, title: String(name || raw.title).slice(0, 80), definition: "" }); return concepts.get(k).id; };
    const okItem = (it) => it && typeof it.prompt === "string" && Array.isArray(it.options) && it.options.length >= 2 && it.options.length <= 6 && Number.isInteger(it.answer) && it.answer >= 0 && it.answer < it.options.length;
    const mk = (use) => (it, i) => ({ id: `${id}.${use}${i + 1}`, use, type: "mcq", concepts: [cid(it.concept)], prompt: it.prompt, options: it.options, answer: it.answer, explanation: it.explanation || "", hint: use === "assess" ? "" : it.hint || "" });
    const checks = (raw.checks || []).filter(okItem).map(mk("check")), practice = (raw.practice || []).filter(okItem).map(mk("practice")), assess = (raw.assessment || []).filter(okItem).map(mk("assess"));
    const firstConcept = [...concepts.values()][0]?.id || cid(raw.title);
    const explainMd = `${raw.explanation || ""}${(raw.keyPoints || []).length ? `\n\n**Key points**\n\n${raw.keyPoints.map((k) => `- ${k}`).join("\n")}` : ""}`;
    const blocks = [{ type: "intro", ...raw.intro }];
    if ((raw.prerequisites || []).length) blocks.push({ type: "prereq", note: "" });
    blocks.push({ type: "explain", title: "Explanation", md: explainMd });
    if (checks[0]) blocks.push({ type: "check", item: checks[0].id });
    (raw.examples || []).forEach((ex) => blocks.push({ type: "worked", title: ex.title || "Worked example", problem: ex.problem, steps: ex.steps || [], answer: ex.answer, pitfalls: ex.pitfall ? [ex.pitfall] : [] }));
    checks.slice(1).forEach((c) => blocks.push({ type: "check", item: c.id }));
    if (practice.length) blocks.push({ type: "practice", items: practice.map((p) => p.id) });
    if (assess.length) blocks.push({ type: "assess", count: Math.min(5, assess.length) });
    blocks.push({ type: "revise" });
    return {
      schema: "recalro.topic/1", id, ai: true, query, level, subject: "ai-lessons", subjectTitle: raw.subject || "", module: id, title: raw.title || query, summary: raw.intro?.what || "", uncertainty: raw.uncertainty || "",
      prerequisites: (raw.prerequisites || []).map((p) => ({ title: p.title, why: p.why })), concepts: [...concepts.values()], review: { state: "ai-generated" }, furtherReading: [],
      lesson: { blocks }, items: [...checks, ...practice, ...assess],
      flashcards: (raw.flashcards || []).filter((f) => f.front && f.back).map((f, i) => ({ id: `${id}.f${i + 1}`, concept: firstConcept, front: f.front, back: f.back })),
      vault: (raw.vault || []).filter((v) => v.name && v.detail).map((v, i) => ({ id: `${id}.v${i + 1}`, category: v.category, name: v.name, explanation: v.detail })),
    };
  }
  const aiError = (res, data) => res.status === 401 ? "Sign in to use Recalro AI." : res.status === 429 ? "You've reached today's Recalro AI limit. It resets tomorrow; reviewed lessons, your flashcards and practice still work." : res.status === 422 ? "Recalro AI only builds lessons on academic topics. Try naming the subject and the idea you want to learn, for example \u201cphotosynthesis in biology\u201d." : res.status === 413 ? "That conversation is too long to turn into one lesson." : data.error || (res.status >= 500 ? "Recalro AI isn't available right now. Try again in a moment; nothing was used from your daily limit if it failed before starting." : "Recalro couldn't build that lesson.");
  /* opts.context: tutor messages [{role, content}] for "Save as lesson"; opts.source: where the lesson came from. */
  async function generateAI(query, level, btn, opts = {}) {
    if (navigator.onLine === false) throw Object.assign(new Error("You're offline. Connect to the internet to build an AI lesson; your saved lessons still work offline."), { status: 0 });
    const headers = await authHeaders();
    let res;
    try { res = await fetch("/api/teach", { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify({ topic: query, level, ...(opts.context ? { context: opts.context } : {}) }) }); }
    catch { throw Object.assign(new Error("The connection dropped before Recalro AI answered. Check your internet and try again."), { status: 0 }); }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw Object.assign(new Error(aiError(res, data)), { status: res.status });
    const id = "ai-" + R.uid(), topic = fromAI(id, query, data.lesson, level);
    if (!topic.items.some((i) => i.use === "check") || topic.items.filter((i) => i.use === "assess").length < 3) throw new Error("Recalro AI returned an incomplete lesson. Try rephrasing your topic.");
    if (opts.source) topic.source = opts.source;
    const all = L().ai;
    all[id] = { id, query, level, title: topic.title, subject: data.lesson.subject || "", topic, source: opts.source || null, saved: !!opts.source, createdAt: now(), updatedAt: now() };
    pruneAI();
    R.save();
    return id;
  }
  /* Stored AI lessons sync with the account, so they are bounded: the 12 most recent generated lessons plus up to
     20 lessons the student saved from the tutor. Progress in the activity log is always kept. */
  function pruneAI() {
    const all = L().ai, byDate = (a, b) => (b.updatedAt || "").localeCompare(a.updatedAt || "");
    const drop = [...Object.values(all).filter((a) => !a.saved).sort(byDate).slice(12), ...Object.values(all).filter((a) => a.saved).sort(byDate).slice(20)];
    drop.forEach((a) => { delete all[a.id]; delete L().sessions[a.id]; });
  }
  const savedFrom = (chatId, upto) => Object.values(L().ai).find((a) => a.source?.kind === "tutor" && a.source.chat === chatId && a.source.upto === upto) || null;
  function teachCardHTML(query, { prominent }) {
    return `<section class="lx-teach ${prominent ? "is-prominent" : ""}" data-teach-card>
      <div class="lx-teach-head"><span class="lx-teach-ic">${icon("sparkles")}</span><div>
        <h3>${prominent ? `No reviewed lesson on “${esc(query)}” yet` : "Want it explained another way?"}</h3>
        <p>${prominent ? "Recalro AI can build an interactive lesson for you now: explanation, worked example, quick checks, practice and a mastery check." : "Generate a separate AI lesson on this topic."}</p></div></div>
      <p class="lx-ai-note">${icon("info")}<span><b>AI-generated, not reviewed by an academic.</b> It can contain mistakes; check important facts against your course materials. Uses one of your daily Recalro AI requests.</span></p>
      <div class="lx-teach-row">${ui.segmented("teachLevel", [["simple", "Beginner"], ["standard", "Standard"], ["deeper", "Advanced"]], "standard")}
        <button type="button" class="btn ${prominent ? "btn-primary" : "btn-soft"}" data-teach="${esc(query)}">${icon("sparkles")}<span>Teach me with AI</span></button></div>
      <p class="lx-err" data-teach-err hidden></p></section>`;
  }
  function wireTeach(view) {
    view.addEventListener("click", async (e) => {
      const seg = e.target.closest("[data-seg='teachLevel']");
      if (seg) { const card = seg.closest("[data-teach-card]"); R.$$("[data-seg='teachLevel']", card).forEach((b) => { const on = b === seg; b.classList.toggle("is-on", on); b.setAttribute("aria-pressed", String(on)); b.setAttribute("aria-checked", String(on)); }); card.dataset.level = seg.dataset.value; return; }
      const btn = e.target.closest("[data-teach]");
      if (!btn || btn.disabled) return;
      const card = btn.closest("[data-teach-card]"), err = R.$("[data-teach-err]", card);
      btn.disabled = true; err.hidden = true;
      const label = btn.querySelector("span"), was = label.textContent;
      label.textContent = "Building your lesson…"; btn.classList.add("is-loading");
      try { const id = await generateAI(btn.dataset.teach, card.dataset.level || "standard", btn); R.go(`learn/ai/${id}`); }
      catch (error) {
        err.hidden = false; err.innerHTML = `${esc(error.message || "Something went wrong.")}${error.status === 401 ? ` <a href="#/app/settings">Account</a>` : ""}`;
        btn.disabled = false; label.textContent = was; btn.classList.remove("is-loading");
      }
    });
  }

  /* ======================= Pages ======================= */
  R.page("learn", {
    title: "Learn",
    crumb: (ctx) => ({ search: "Search", subject: "Subject", course: "Course", topic: "Topic", lesson: "Lesson", ai: "AI lesson", book: ctx.sub[2] ? "Chapter" : "Textbook" }[ctx.sub[0]] || null),
    render(view, ctx) {
      const [kind, id] = ctx.sub;
      view.classList.add("lx");
      wireSearch(view);
      wireTeach(view);
      if (kind === "ai") return renderPlayer(view, ctx, "ai", id);
      view.innerHTML = libraryLoading();
      const draw = () => {
        if (!view.isConnected) return;
        if (kind === "search") return renderSearch(view, ctx);
        if (kind === "subject") return renderSubject(view, id);
        if (kind === "course") return renderCourse(view, id);
        if (kind === "topic") return renderTopic(view, id);
        if (kind === "lesson") return renderPlayer(view, ctx, "lesson", id);
        if (kind === "book") return ctx.sub[2] ? renderChapter(view, ctx, id, ctx.sub[2]) : renderBook(view, id, ctx);
        return renderHome(view);
      };
      R.library.load().then(draw).then(() => fillPq(view)).catch(() => { if (!view.isConnected) return; if (kind === "search" || !kind) draw(); else view.innerHTML = ui.empty({ icon: "refresh", title: "Couldn't load the library", body: "Check your connection and try again.", action: ui.btn("Try again", { icon: "refresh", attrs: "data-retry" }) }); view.addEventListener("click", (e) => { if (e.target.closest("[data-retry]")) R.refresh(); }); });
    },
  });
  /* Past-question buttons appear only for courses whose questions are published (or in the local pilot). */
  function fillPq(view) {
    const slots = R.$$("[data-pq-slot]", view);
    if (!slots.length || !R.pastq?.load) return;
    R.pastq.load().then(() => slots.forEach((el) => {
      if (el.isConnected && R.pastq.hasCourse(el.dataset.pqSlot)) el.innerHTML = `<a class="btn btn-soft" href="#/app/pastq/course/${esc(el.dataset.pqSlot)}">${icon("clipboard")}<span>${esc(el.dataset.pqLabel)}</span></a>`;
    })).catch(() => {});
  }
  function wireSearch(view) {
    view.addEventListener("submit", (e) => {
      const f = e.target.closest("[data-search]"); if (!f) return;
      e.preventDefault();
      const q = new FormData(f).get("q").trim();
      if (q) R.go(`learn/search?q=${encodeURIComponent(q)}`);
    });
  }

  /* ---------- Home ---------- */
  function renderHome(view) {
    const ready = R.library.ready(), subjects = ready ? R.library.subjectsWithLessons() : [], courses = ready ? (R.library.index().courses || []).filter((c) => c.units.some((u) => u.topics.length)) : [];
    const cont = continueList().slice(0, 4), weak = weakConcepts().slice(0, 4), ai = Object.values(L().ai).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, 4);
    const preview = R.library.mode() === "preview";
    view.innerHTML = `
      <section class="lx-hero">
        <p class="eyebrow">Learn</p>
        <h1>What do you want to learn today?</h1>
        <p>Search a topic, concept, formula or course code. Learn it step by step, check your understanding, then keep it with spaced repetition.</p>
        ${searchBox("", { big: true })}
        <div class="lx-try">Try: ${["Newton's second law", "What is differentiation?", "GST 118", "scientific method"].map((q) => `<a href="#/app/learn/search?q=${encodeURIComponent(q)}">${esc(q)}</a>`).join("")}</div>
      </section>
      <div class="fq-slot" data-fq-slot>${R.formulas?.promoHTML?.() || ""}</div>
      ${preview ? `<p class="lx-preview">${icon("info")}<span><b>Local preview.</b> ${esc(R.library.notice())} Students on the live site only see reviewed lessons.</span></p>` : ""}
      ${cont.length ? `<section class="lx-section"><h2>Continue learning</h2><div class="lx-cont">${cont.map(({ s, p }) => continueCard(s, p)).join("")}</div></section>` : ""}
      ${(L().bookmarks || []).length ? `<section class="lx-section"><h2>Bookmarks</h2><ul class="lx-marks">${L().bookmarks.slice(0, 4).map((b) => `<li><a href="#/app/learn/lesson/${b.topic}?step=${b.step}${b.course ? `&course=${encodeURIComponent(b.course)}` : ""}">${icon("bookmark")}<span><b>${esc(b.label)}</b><small>${esc(b.title)}</small></span></a></li>`).join("")}</ul></section>` : ""}
      ${weak.length ? `<section class="lx-section"><h2>Concepts to revisit</h2><ul class="lx-weak">${weak.map((w) => `<li><span>${icon("target")}</span><div><b>${esc(w.title)}</b><small>${esc(w.topicTitle)} · missed ${w.errors} of your last ${w.attempts}</small></div><a class="btn btn-soft btn-sm" href="#/app/${lessonRoute(w.topic)}">Review</a></li>`).join("")}</ul></section>` : ""}
      <section class="lx-section"><h2>Subjects</h2>
        ${subjects.length ? `<div class="lx-subjects">${subjects.map((s) => { const n = R.library.lessonCount(s.id); return `<a class="lx-subject" href="#/app/learn/subject/${s.id}"><span class="lx-subject-ic">${icon(s.icon || "book")}</span><b>${esc(s.title)}</b><small>${R.plural(n, "lesson")}</small></a>`; }).join("")}</div>`
          : `<div class="lx-empty-lib">${icon("book")}<div><b>Reviewed lessons are on their way</b><p>Recalro's own lessons appear here once an academic reviewer has approved them. Meanwhile, search any topic for an AI-generated lesson (clearly labelled), or practise verified past questions.</p><a class="btn btn-soft btn-sm" href="#/app/pastq">${icon("cap")}<span>Past questions</span></a></div></div>`}
      </section>
      ${courses.length ? `<section class="lx-section"><h2>Courses</h2><div class="lx-courses">${courses.map(courseCard).join("")}</div></section>` : ""}
      <div data-books-slot></div>
      ${ai.length ? `<section class="lx-section"><h2>Your AI lessons</h2><div class="lx-cont">${ai.map((a) => { const p = topicProgress(a.id, a.topic); return `<a class="lx-ccard" href="#/app/learn/ai/${a.id}"><span class="lx-badge is-ai">${icon("sparkles")}AI</span><b>${esc(a.title)}</b><small>${statePill(p)} · ${R.relTime(a.updatedAt)}</small></a>`; }).join("")}</div></section>` : ""}
      <section class="lx-section lx-uploads"><p>${icon("upload")}<span>Studying from your own notes? <a href="#/app/subjects">Add a subject and upload materials</a>.</span></p></section>`;
    if (ready) fillBooks(view);
  }
  function continueCard(s, p) {
    const t = R.library.topicSummary(s.key) || { title: L().ai[s.key]?.title };
    const steps = s.stepCount || null;
    return `<a class="lx-ccard" href="#/app/${lessonRoute(s.key)}">${L().ai[s.key] ? `<span class="lx-badge is-ai">${icon("sparkles")}AI</span>` : ""}<b>${esc(t.title)}</b>
      ${steps ? ui.progress(Math.round(((s.step + 1) / steps) * 100), { label: `${t.title}: step ${s.step + 1} of ${steps}` }) : ""}
      <small>${statePill(p)} · ${R.relTime(s.updatedAt)}</small></a>`;
  }
  function courseCard(c) {
    const withLessons = c.units.filter((u) => u.topics.length).length;
    const n = c.units.reduce((k, u) => k + u.topics.length, 0);
    return `<a class="lx-course" href="#/app/learn/course/${c.id}"><span class="lx-course-code">${esc(c.code || "Course")}</span><b>${esc(c.title)}</b><small>${c.kind === "recalro" ? `Recalro course · ${R.plural(n, "lesson")}` : `${esc(c.institutionName || "")} · ${withLessons} of ${c.units.length} units have lessons`}</small></a>`;
  }

  /* ---------- Search ---------- */
  function renderSearch(view, ctx) {
    const q = (ctx.query.q || "").trim();
    const res = R.library.ready() ? R.library.search(q) : null;
    const best = res?.best ? R.library.topicSummary(res.best) : null;
    const fixes = (res?.corrections || []).filter(([a, b]) => a !== b);
    const shown = res ? res.groups.filter((g) => !(best && g.kind === "lesson" && g.items.length === 1 && g.items[0].topic === res.best)) : [];
    view.innerHTML = `
      <div class="lx-searchbar">${searchBox(q, { id: "learnQ2" })}</div>
      ${!res ? `<p class="lx-preview">${icon("info")}<span>The library couldn't be loaded, so only AI lessons are available right now.</span></p>` : ""}
      ${fixes.length ? `<p class="lx-fix">${icon("search")}<span>Showing results for <b>${esc(fixes.map(([, b]) => b).join(", "))}</b> (you typed ${esc(fixes.map(([a]) => a).join(", "))})</span></p>` : ""}
      ${res?.course ? courseHero(res.course) : ""}
      ${best ? `<div data-best="${esc(res.best)}">${bestSkeleton(best)}</div>` : ""}
      ${res && !best && !res.course && !shown.length ? `<div class="lx-none"><h2>Nothing in the library matches “${esc(q)}”</h2><p>Recalro is adding reviewed lessons subject by subject. Try different words, or let Recalro AI teach it.</p></div>` : ""}
      ${!best ? teachCardHTML(q, { prominent: true }) : ""}
      ${shown.map(groupHTML).join("")}
      ${best ? teachCardHTML(q, { prominent: false }) : ""}
      <p class="lx-tutor-line">${icon("sparkles")}<span>Have a specific question? <a href="${tutorHref(q)}">Ask the AI Tutor</a></span></p>`;
    if (best) R.library.topic(res.best).then((t) => { const box = R.$(`[data-best]`, view); if (box && t) box.innerHTML = bestHTML(t, res); }).catch(() => {});
    R.$("#learnQ2", view)?.focus({ preventScroll: true });
  }
  const bestSkeleton = (s) => `<section class="lx-best"><div class="lx-best-top"><h2>${esc(s.title)}</h2></div><p>${esc(s.summary)}</p>${libraryLoading()}</section>`;
  function bestHTML(t, res) {
    const p = topicProgress(t.id, t), sess = p.sess, steps = buildSteps(t);
    // Feature a concept's definition only when that concept is the single best match.
    const top = res.results[0]?.doc;
    const concept = top && top.kind === "concept" && top.topic === t.id ? t.concepts.find((c) => `concept:${c.id}` === top.id) : null;
    const firstWorked = steps.findIndex((s) => s.type === "worked"), firstPractice = steps.findIndex((s) => s.type === "practice");
    const chapters = R.library.chapterLinks(t.id);
    const subj = R.library.subject(t.subject), mod = subj?.modules.find((m) => m.id === t.module);
    const related = (mod?.topics || []).filter((x) => x !== t.id).slice(0, 3);
    const intro = t.lesson.blocks.find((b) => b.type === "intro");
    return `<section class="lx-best">
      <div class="lx-best-top"><span class="lx-crumb">${esc(subj?.title || "")}${mod ? ` · ${esc(mod.title)}` : ""}</span>${reviewBadge(t)}</div>
      <h2><a href="#/app/learn/topic/${t.id}">${esc(t.title)}</a></h2>
      ${concept ? `<div class="lx-def"><b>${esc(concept.title)}</b>${md(concept.definition)}</div>` : `<div class="lx-def">${md(intro?.what || t.summary)}</div>`}
      <div class="lx-best-meta">${statePill(p)}<span>${icon("clock")}${t.estMinutes} min</span><span>${icon("edit")}${R.plural(steps.filter((s) => s.type === "worked").length, "worked example")}</span><span>${icon("zap")}${R.plural(t.items.length, "question")}</span><span>${icon("cards")}${R.plural((t.flashcards || []).length, "flashcard")}</span></div>
      ${(t.prerequisites || []).length ? `<p class="lx-prereq-line">${icon("map")}<span>Helps to know first: ${t.prerequisites.map((x) => typeof x === "string" ? `<a href="#/app/learn/topic/${x}">${esc(topicTitle(x))}</a>` : `<a href="#/app/learn/search?q=${encodeURIComponent(x.title)}">${esc(x.title)}</a>`).join(", ")}</span></p>` : ""}
      <div class="lx-best-actions">
        <a class="btn btn-primary" href="#/app/learn/lesson/${t.id}">${icon("play")}<span>${sess ? "Continue lesson" : "Start learning"}</span></a>
        ${firstWorked >= 0 ? `<a class="btn btn-soft" href="#/app/learn/lesson/${t.id}?step=${firstWorked}">${icon("edit")}<span>Worked examples</span></a>` : ""}
        ${firstPractice >= 0 ? `<a class="btn btn-soft" href="#/app/learn/lesson/${t.id}?step=${firstPractice}">${icon("zap")}<span>Practice</span></a>` : ""}
        <a class="btn btn-ghost" href="${tutorHref(`Help me understand ${t.title}.`)}">${icon("sparkles")}<span>Ask the tutor</span></a>
      </div>
      ${partOfCourse(t.id)}
      ${bookLinksHTML(t.id, { card: false })}
      ${chapters.length ? `<div class="lx-reading"><b>Read more (external textbooks)</b>${chapters.map(readingLink).join("")}</div>` : ""}
      ${related.length ? `<p class="lx-related">Related: ${related.map((x) => `<a href="#/app/learn/topic/${x}">${esc(topicTitle(x))}</a>`).join(" · ")}</p>` : ""}
    </section>`;
  }
  /* Topics found through search lead into their full course. */
  function partOfCourse(topicId) {
    const ids = R.library.index()?.topicCourses?.[topicId] || [];
    const cs = ids.map((id) => R.library.course(id)).filter(Boolean);
    if (!cs.length) return "";
    return `<p class="lx-partof">${icon("map")}<span>Part of ${cs.map((c) => { const all = c.units.flatMap((u) => u.topics), i = all.indexOf(topicId); return `<a href="#/app/learn/course/${c.id}"><b>${esc(c.code ? `${c.code} · ${c.title}` : c.title)}</b></a> (lesson ${i + 1} of ${all.length})`; }).join(", ")}. <a href="#/app/learn/lesson/${topicId}?course=${encodeURIComponent(cs[0].id)}">Learn it inside the course</a></span></p>`;
  }
  const readingLink = (d) => `<a class="lx-ext" href="${esc(d.url)}" target="_blank" rel="noopener noreferrer">${icon("arrow-up-right")}<span><b>${esc(d.title)}</b><small>${esc(d.snippet)}</small></span></a>`;
  function courseHero(doc) {
    const c = R.library.course(doc.course);
    if (!c) return "";
    const n = c.units.reduce((k, u) => k + u.topics.length, 0);
    return `<section class="lx-best is-course"><div class="lx-best-top"><span class="lx-course-code">${esc(c.code || "Course")}</span><span class="lx-crumb">${esc(c.kind === "recalro" ? `Recalro course · ${R.plural(n, "lesson")} · ${c.units.length} modules` : c.institutionName || "")}</span></div>
      <h2><a href="#/app/learn/course/${c.id}">${esc(c.title)}</a></h2>
      <p class="muted small">${esc(c.kind === "recalro" ? c.description : c.outlineNote || "")}</p>
      <div class="lx-best-actions"><a class="btn btn-primary" href="#/app/learn/course/${c.id}">${icon("map")}<span>${c.kind === "recalro" ? "Open the course" : "Course map"}</span></a>${c.pastqCourse ? `<span data-pq-slot="${esc(c.pastqCourse)}" data-pq-label="Past questions"></span>` : ""}</div></section>`;
  }
  function groupHTML(g) {
    return `<section class="lx-group"><h3>${icon(g.icon)}${esc(g.label)}</h3><ul>${g.items.map((d) => {
      const steps = d.topic && R.library.topicSummary(d.topic);
      let href = "#", ext = false, body = d.snippet ? `<small>${R.texText(d.snippet)}</small>` : "";
      if (d.kind === "lesson") href = `#/app/learn/topic/${d.topic}`;
      else if (d.kind === "concept") href = `#/app/learn/topic/${d.topic}`;
      else if (d.kind === "formula") { href = d.quest ? `#/app/formulas/formula/${encodeURIComponent(d.quest)}` : `#/app/learn/topic/${d.topic}`; body = d.formula ? `<small class="lx-formula">${R.texText(`$${d.formula}$`)}</small>` : body; }
      else if (d.kind === "example") href = `#/app/learn/lesson/${d.topic}?block=${d.block}`;
      else if (d.kind === "practice") href = `#/app/learn/lesson/${d.topic}?item=${encodeURIComponent(d.item)}`;
      else if (d.kind === "course") href = `#/app/learn/course/${d.course}`;
      else if (d.kind === "pastq") href = `#/app/pastq/course/${d.pastqCourse}`;
      else if (d.kind === "book") href = d.chapter ? chapterHref(d.book, d.chapter, d.section) : `#/app/learn/book/${d.book}`;
      else if (d.kind === "reading") { href = d.url || "#"; ext = true; }
      const where = steps && d.kind !== "lesson" ? `<em>${esc(steps.title)}</em>` : "";
      return `<li><a href="${esc(href)}" ${ext ? 'target="_blank" rel="noopener noreferrer"' : ""}><span><b>${R.texText(d.title)}</b>${body}${where}</span>${icon(ext ? "arrow-up-right" : "chevron-right")}</a></li>`;
    }).join("")}</ul></section>`;
  }

  /* ---------- Subject roadmap ---------- */
  function renderSubject(view, id) {
    const s = R.library.subject(id);
    if (!s || !R.library.lessonCount(id)) { view.innerHTML = ui.empty({ icon: "book", title: "No lessons in this subject yet", body: "Search for a topic instead, or ask Recalro AI to teach it.", action: ui.link("Back to Learn", "learn") }); return; }
    view.innerHTML = `${ui.header({ eyebrow: "Learn", title: s.title, desc: s.description || "" })}
      <div class="lx-road">${s.modules.filter((m) => m.topics.length).map((m) => `<section class="lx-road-mod"><h2>${esc(m.title)}</h2><ol>${m.topics.map((tid, i) => {
        const t = R.library.topicSummary(tid), p = topicProgress(tid);
        return `<li class="lx-road-item is-${p.state}"><span class="lx-road-dot">${p.state === "mastered" ? icon("award") : i + 1}</span><a href="#/app/learn/topic/${tid}"><b>${esc(t.title)}</b><small>${esc(t.summary)}</small><span class="lx-road-meta">${statePill(p)}<span>${t.estMinutes} min</span>${t.review.state !== "published" ? reviewBadge(t) : ""}</span></a></li>`;
      }).join("")}</ol></section>`).join("")}</div>`;
  }

  /* ---------- Course overview: curriculum, progress, continue ---------- */
  function renderCourse(view, id) {
    const c = R.library.course(id);
    if (!c) { view.innerHTML = ui.empty({ icon: "cap", title: "Course not found", body: "It may not have any published lessons yet.", action: ui.link("Back to Learn", "learn") }); return; }
    const cur = { kind: "course", id: c.id, title: c.title, units: c.units.map((u) => ({ title: u.title, topics: u.topics, planned: u.planned || [] })) };
    const pr = curriculumProgress(cur);
    const nextId = pr.ids.find((tid) => STATE_WEIGHT[topicProgress(tid).state] < 0.4) || pr.ids.find((tid) => topicProgress(tid).state !== "mastered") || pr.ids[0];
    const started = pr.ids.some((tid) => topicProgress(tid).state !== "new");
    const marks = (L().bookmarks || []).filter((b) => pr.ids.includes(b.topic)).slice(0, 5);
    view.classList.add("lx-wide");
    view.innerHTML = `
      <section class="lx-course-hero">
        <p class="eyebrow">${esc(c.kind === "recalro" ? `Recalro course · ${R.library.subject(c.subject)?.title || ""}` : `${c.institutionName || ""}${c.level ? ` · ${c.level} level` : ""}`)}</p>
        <h1>${esc(c.code ? `${c.code} · ${c.title}` : c.title)}</h1>
        <p>${esc(c.kind === "recalro" ? c.description : c.outlineNote || "")}</p>
        <div class="lx-course-stats"><span>${icon("book")}${R.plural(pr.total, "lesson")}${pr.planned ? ` · ${pr.planned} more planned` : ""}</span>${pr.minutes ? `<span>${icon("clock")}About ${Math.round(pr.minutes / 6) / 10} hours</span>` : ""}<span>${icon("check")}${pr.completed} completed</span><span>${icon("award")}${pr.mastered} mastered</span></div>
        ${ui.progress(pr.pct, { label: `Course progress ${pr.pct}%` })}
        <div class="lx-best-actions">${nextId ? `<a class="btn btn-primary btn-lg" href="${lessonHref(nextId, cur)}">${icon("play")}<span>${started ? `Continue: ${esc(topicTitle(nextId))}` : "Start the course"}</span></a>` : ""}
          ${c.pastqCourse ? `<span data-pq-slot="${esc(c.pastqCourse)}" data-pq-label="Practise ${esc(c.code)} past questions"></span>` : ""}
          <a class="btn btn-soft" href="#/app/readiness?subject=${encodeURIComponent(`course:${c.id}`)}">${icon("gauge")}<span>Readiness</span></a></div>
        ${c.kind === "recalro" ? `<p class="muted small">${icon("info")} Recalro's own course outline. It isn't tied to any university's syllabus: check your course outline for what your exam covers.</p>` : ""}
      </section>
      ${marks.length ? `<section class="lx-section"><h2>Your bookmarks</h2><ul class="lx-marks">${marks.map((b) => `<li><a href="#/app/learn/lesson/${b.topic}?step=${b.step}&course=${encodeURIComponent(c.id)}">${icon("bookmark")}<span><b>${esc(b.label)}</b><small>${esc(b.title)}</small></span></a></li>`).join("")}</ul></section>` : ""}
      <ol class="lx-units">${c.units.map((u, i) => { const done = u.topics.filter((tid) => STATE_WEIGHT[topicProgress(tid).state] >= 0.4).length; return `<li><span class="lx-unit-n">${i + 1}</span><div><div class="lx-unit-top"><b>${esc(u.title)}</b>${u.topics.length ? `<small>${done} of ${u.topics.length} done</small>` : ""}</div>
        ${u.topics.length || (u.planned || []).length ? `<ul>${u.topics.map((tid) => { const p = topicProgress(tid), t = R.library.topicSummary(tid); return `<li><a href="${lessonHref(tid, cur)}">${esc(t?.title || tid)}</a> ${statePill(p)}${t?.estMinutes ? ` <small class="muted">${t.estMinutes} min</small>` : ""}</li>`; }).join("")}
          ${(u.planned || []).map((title) => `<li class="is-planned">${esc(title)} <small class="muted">Not available yet · <a href="#/app/learn/search?q=${encodeURIComponent(title)}">search or ask AI</a></small></li>`).join("")}</ul>`
          : `<p class="muted small">No Recalro lesson for this unit yet. <a href="#/app/learn/search?q=${encodeURIComponent(u.title)}">Search or ask AI to teach it</a>.</p>`}</div></li>`; }).join("")}</ol>`;
  }

  /* ---------- Topic overview ---------- */
  function renderTopic(view, id) {
    Promise.all([R.library.topic(id), R.formulas?.load?.().catch(() => null)]).then(([t]) => {
      if (!view.isConnected) return;
      if (!t) { view.innerHTML = ui.empty({ icon: "book", title: "This lesson isn't available", body: "It may not have been published yet.", action: ui.link("Search Learn", "learn") }); return; }
      const p = topicProgress(t.id, t), steps = buildSteps(t), sess = p.sess;
      const subj = R.library.subject(t.subject), mod = subj?.modules.find((m) => m.id === t.module);
      const intro = t.lesson.blocks.find((b) => b.type === "intro") || {};
      const chapters = R.library.chapterLinks(t.id), related = (mod?.topics || []).filter((x) => x !== t.id);
      const ev = evidence(t.id);
      view.innerHTML = `
        <section class="lx-topic-head">
          <div class="lx-best-top"><a class="lx-crumb" href="#/app/learn/subject/${t.subject}">${esc(subj?.title || "")}${mod ? ` · ${esc(mod.title)}` : ""}</a>${reviewBadge(t)}</div>
          <h1>${esc(t.title)}</h1><p>${esc(t.summary)}</p>
          <div class="lx-best-meta">${statePill(p)}<span>${icon("clock")}${t.estMinutes} min</span>${p.best != null ? `<span>${icon("target")}Best mastery check ${Math.round(p.best * 100)}%</span>` : ""}</div>
          <p class="lx-next">${icon("info")}<span>${STATE[p.state].next}</span></p>
          <div class="lx-best-actions"><a class="btn btn-primary btn-lg" href="#/app/learn/lesson/${t.id}">${icon("play")}<span>${!sess ? "Start learning" : sess.completedAt ? "Review the lesson" : `Continue · step ${Math.min(sess.step + 1, steps.length)} of ${steps.length}`}</span></a>
            ${sess?.completedAt ? `<a class="btn btn-soft btn-lg" href="#/app/learn/lesson/${t.id}?step=${steps.findIndex((s) => s.type === "assess")}">${icon("target")}<span>Mastery check</span></a>` : ""}</div>
        </section>
        <div class="lx-topic-grid">
          <section class="card lx-card"><h2>What you'll learn</h2><ul class="lx-list">${(intro.outcomes || []).map((o) => `<li>${mdi(o)}</li>`).join("")}</ul>
            <div class="lx-why"><b>Why it matters</b>${md(intro.why)}</div></section>
          <section class="card lx-card"><h2>Concepts</h2><ul class="lx-concepts">${t.concepts.map((c) => { const st = conceptStats(c.id, ev); return `<li><div><b>${esc(c.title)}</b><small>${mdi(c.definition)}</small></div><span class="lx-cstate ${st.weak ? "is-weak" : st.independent >= 2 ? "is-ok" : ""}">${st.weak ? "Needs work" : st.independent >= 2 ? "Answering well" : st.attempts ? "Practising" : "Not tried"}</span></li>`; }).join("")}</ul></section>
          ${(t.prerequisites || []).length ? `<section class="card lx-card"><h2>Before you start</h2><ul class="lx-list">${t.prerequisites.map((x) => typeof x === "string" ? `<li><a href="#/app/learn/topic/${x}">${esc(topicTitle(x))}</a></li>` : `<li>${esc(x.title)} <a class="muted small" href="#/app/learn/search?q=${encodeURIComponent(x.title)}">find</a></li>`).join("")}</ul></section>` : ""}
          <section class="card lx-card"><h2>In this lesson</h2><ul class="lx-includes"><li>${icon("book")}${R.plural(steps.filter((s) => s.type === "explain").length, "explanation")}</li><li>${icon("edit")}${R.plural(steps.filter((s) => s.type === "worked").length, "worked example")}</li><li>${icon("zap")}${R.plural(t.items.filter((i) => i.use !== "assess").length, "check and practice question", "checks and practice questions")}</li><li>${icon("target")}Mastery check (${t.lesson.blocks.find((b) => b.type === "assess")?.count || 0} questions)</li><li>${icon("cards")}${R.plural((t.flashcards || []).length, "flashcard")}</li><li>${icon("archive")}${R.plural((t.vault || []).length, "vault entry", "vault entries")}</li></ul></section>
          ${R.formulas?.topicCard?.(t.id) || ""}
          ${bookLinksHTML(t.id, { card: true })}
          ${chapters.length ? `<section class="card lx-card"><h2>Further reading</h2><p class="muted small">External textbooks, opened on the publisher's site.</p><div class="lx-reading">${chapters.map(readingLink).join("")}</div></section>` : ""}
          ${related.length ? `<section class="card lx-card"><h2>Related topics</h2><ul class="lx-list">${related.map((x) => `<li><a href="#/app/learn/topic/${x}">${esc(topicTitle(x))}</a></li>`).join("")}</ul></section>` : ""}
        </div>`;
    }).catch(() => { if (view.isConnected) view.innerHTML = ui.empty({ icon: "refresh", title: "Couldn't load this lesson", body: "Check your connection and try again.", action: ui.btn("Try again", { attrs: "data-retry" }) }); view.addEventListener("click", (e) => { if (e.target.closest("[data-retry]")) R.refresh(); }); });
  }

  /* ======================= Textbook reader =======================
     Hosted open textbooks (content/library/books). Reading is tracked as "read" progress per chapter; it never
     counts towards understanding or mastery, which come only from answering questions in lessons. */
  const READ_DONE = 0.95;
  const reading = () => (L().reading = L().reading || {});
  const bookMarks = () => (L().bookMarks = L().bookMarks || []);
  const secSlug = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  const chapterHref = (book, ch, sec) => `#/app/learn/book/${book}/${ch}${sec ? `?s=${encodeURIComponent(sec)}` : ""}`;
  const readState = (book, ch) => reading()[`${book}/${ch}`] || null;
  const readPill = (r) => (r?.done ? `<span class="lx-state is-completed">${icon("check")}Read</span>` : r?.pct > 0.02 ? `<span class="lx-state is-viewed">${icon("book")}${Math.round(r.pct * 100)}% read</span>` : `<span class="lx-state is-new">${icon("book")}Not started</span>`);
  function bookAttribution(b, { full }) {
    return `<aside class="lx-attrib" aria-label="Source and licence">
      <p>${icon("info")}<span>${esc(b.attribution)} <a href="${esc(b.licenseUrl)}" target="_blank" rel="noopener noreferrer license">${esc(b.license)}</a> · <a href="${esc(b.sourceUrl)}" target="_blank" rel="noopener noreferrer">Original book</a></span></p>
      ${full ? `<p class="muted small"><b>Changes:</b> ${esc(b.changes)}</p>` : ""}</aside>`;
  }
  const textbooksHTML = (list) => `<div class="lx-books">${list.map((b) => {
    const done = b.chapters.filter((c) => readState(b.id, c.id)?.done).length;
    return `<a class="lx-bookcard" href="#/app/learn/book/${b.id}"><span class="lx-bookcard-ic">${icon("book")}</span><span><b>${esc(b.title)}</b>${b.subtitle ? `<small>${esc(b.subtitle)}</small>` : ""}<small>${esc(b.authors.join(", "))} · ${esc(b.license)}</small><small>${R.plural(b.chapters.length, "chapter")}${done ? ` · ${done} read` : ""}</small></span></a>`;
  }).join("")}</div>`;
  function fillBooks(view) {
    const slot = R.$("[data-books-slot]", view);
    if (!slot) return;
    R.library.books().then((list) => { if (slot.isConnected && list.length) slot.innerHTML = `<section class="lx-section"><h2>Textbooks</h2><p class="muted small">Open textbooks you can read here, with lessons to practise each chapter.</p>${textbooksHTML(list)}</section>`; }).catch(() => {});
  }

  function renderBook(view, bookId, ctx) {
    R.library.books().then((list) => {
      if (!view.isConnected) return;
      const b = list.find((x) => x.id === bookId);
      if (!b) { view.innerHTML = ui.empty({ icon: "book", title: "This textbook isn't available", body: "It may not have been cleared for publication yet.", action: ui.link("Back to Learn", "learn") }); return; }
      const q = (ctx.query.q || "").trim();
      const hits = q ? R.library.searchBook(b.id, q) : [];
      const marks = bookMarks().filter((m) => m.book === b.id).slice(0, 6);
      const lastKey = Object.values(reading()).filter((r) => r.book === b.id).sort((x, y) => (y.updatedAt || "").localeCompare(x.updatedAt || ""))[0];
      const resume = lastKey && b.chapters.find((c) => c.id === lastKey.chapter);
      const done = b.chapters.filter((c) => readState(b.id, c.id)?.done).length;
      view.innerHTML = `
        <section class="lx-topic-head lx-book-head">
          <p class="eyebrow">Textbook · ${esc(R.library.subject(b.subject)?.title || "")}</p>
          <h1>${esc(b.title)}</h1>${b.subtitle ? `<p>${esc(b.subtitle)}</p>` : ""}
          <p class="muted small">${esc(b.authors.join(", "))}</p>
          <div class="lx-best-meta"><span>${icon("book")}${R.plural(b.chapters.length, "chapter")}</span><span>${icon("check")}${done} read</span><span>${icon("clock")}About ${b.chapters.reduce((n, c) => n + c.minutes, 0)} min</span></div>
          <div class="lx-best-actions"><a class="btn btn-primary" href="${chapterHref(b.id, (resume || b.chapters[0]).id)}">${icon("play")}<span>${resume ? `Continue: ${esc(resume.title)}` : "Start reading"}</span></a></div>
          <form class="lx-booksearch" data-booksearch role="search"><label class="sr-only" for="lxBookQ">Search this textbook</label><input id="lxBookQ" name="q" type="search" value="${esc(q)}" placeholder="Search this textbook" autocomplete="off"><button class="btn btn-soft" type="submit">${icon("search")}<span>Search</span></button></form>
        </section>
        ${q ? `<section class="lx-group"><h3>${icon("search")}${hits.length ? `${R.plural(hits.length, "match", "matches")} for “${esc(q)}”` : `Nothing in this textbook matches “${esc(q)}”`}</h3>${hits.length ? `<ul>${hits.map((d) => `<li><a href="${chapterHref(b.id, d.chapter, d.section)}"><span><b>${esc(d.title)}</b><small>${esc(clipText(d.text, 140))}</small></span>${icon("chevron-right")}</a></li>`).join("")}</ul>` : ""}</section>` : ""}
        ${marks.length ? `<section class="lx-section"><h2>Your bookmarks</h2><ul class="lx-marks">${marks.map((m) => `<li><a href="${chapterHref(m.book, m.chapter, m.section)}">${icon("bookmark")}<span><b>${esc(m.label)}</b><small>${esc(m.title)}</small></span></a></li>`).join("")}</ul></section>` : ""}
        <section class="lx-section"><h2>Contents</h2><ol class="lx-toc">${b.chapters.map((c) => `<li><a href="${chapterHref(b.id, c.id)}"><span class="lx-toc-n">${c.n ?? ""}</span><span><b>${esc(c.title)}</b><small>${c.minutes} min read${c.sections.length ? ` · ${R.plural(c.sections.length, "section")}` : ""}</small></span>${readPill(readState(b.id, c.id))}</a></li>`).join("")}</ol></section>
        ${bookAttribution(b, { full: true })}`;
      view.addEventListener("submit", (e) => { const f = e.target.closest("[data-booksearch]"); if (!f) return; e.preventDefault(); const v = new FormData(f).get("q").trim(); R.go(`learn/book/${b.id}${v ? `?q=${encodeURIComponent(v)}` : ""}`); });
    }).catch(() => { if (view.isConnected) view.innerHTML = ui.empty({ icon: "refresh", title: "Couldn't load this textbook", body: "Check your connection and try again.", action: ui.btn("Try again", { attrs: "data-retry" }) }); view.addEventListener("click", (e) => { if (e.target.closest("[data-retry]")) R.refresh(); }); });
  }
  const clipText = (s, n) => { const t = String(s || "").replace(/\s+/g, " ").trim(); return t.length > n ? `${t.slice(0, n - 1)}…` : t; };

  function renderChapter(view, ctx, bookId, chapterId) {
    R.library.chapter(bookId, chapterId).then((res) => {
      if (!view.isConnected) return;
      if (!res) { view.innerHTML = ui.empty({ icon: "book", title: "This chapter isn't available", body: "It may not have been cleared for publication yet.", action: ui.link("Back to Learn", "learn") }); return; }
      const { book: b, chapter: ch } = res, key = `${b.id}/${ch.id}`;
      const rec = () => (reading()[key] = reading()[key] || { book: b.id, chapter: ch.id, pct: 0, done: false, updatedAt: now() });
      const saved = readState(b.id, ch.id);
      const lessons = (ch.topics || []).filter((id) => R.library.topicSummary(id));
      view.classList.add("lx-reader-view");
      const draw = () => {
        const r = readState(b.id, ch.id);
        view.innerHTML = `
          <nav class="lx-reader-bar" aria-label="Textbook">
            <a class="lx-crumb" href="#/app/learn/book/${b.id}">${icon("chevron-left")}<span>${esc(b.title)}</span></a>
            <span class="lx-reader-tools"><span data-readpill>${readPill(r)}</span>
              <button type="button" class="btn btn-ghost btn-sm" data-bookmark-sec aria-label="Bookmark the section you are reading">${icon("bookmark")}<span>Bookmark</span></button></span>
          </nav>
          <article class="lx-reader" aria-labelledby="lxChTitle">
            <header><p class="eyebrow">${ch.n != null ? `Chapter ${ch.n}` : "Chapter"} · ${Math.max(1, Math.round((b.chapters.find((c) => c.id === ch.id)?.words || 0) / 200))} min read</p><h1 id="lxChTitle" tabindex="-1">${esc(ch.title)}</h1>
              ${bookAttribution(b, { full: false })}
              ${ch.sections.length > 1 ? `<details class="lx-reader-toc"><summary>In this chapter</summary><ul>${ch.sections.map((s) => `<li><button type="button" class="linkish" data-jump="${esc(s.id)}">${esc(s.title)}</button></li>`).join("")}</ul></details>` : ""}
              ${r && !r.done && r.pct > 0.08 && !ctx.query.s ? `<p class="lx-resume"><button type="button" class="btn btn-soft btn-sm" data-resume>${icon("play")}<span>Resume where you left off (${Math.round(r.pct * 100)}%)</span></button></p>` : ""}
            </header>
            <div class="lx-reader-body lx-md" data-chbody>${md(ch.md)}</div>
            <footer class="lx-reader-end">
              ${lessons.length ? `<section class="lx-reader-practice"><h2>Practise what you read</h2><p class="muted small">Reading counts as reading progress only. Understanding and mastery come from answering questions in a lesson.</p>${lessons.map((id) => { const t = R.library.topicSummary(id), p = topicProgress(id); return `<a class="lx-ccard" href="#/app/learn/lesson/${id}"><b>${esc(t.title)}</b><small>${statePill(p)} · ${t.estMinutes} min lesson</small></a>`; }).join("")}</section>` : ""}
              <div class="lx-reader-done">${r?.done ? `<p>${icon("check-circle")}<span>You've read this chapter.</span></p>` : `<button type="button" class="btn btn-soft" data-mark-read>${icon("check")}<span>Mark chapter as read</span></button>`}
                <a class="btn btn-ghost" href="${tutorHref(`I'm reading "${ch.title}" in ${b.title}. Help me understand it.`)}">${icon("sparkles")}<span>Ask the tutor</span></a></div>
              <div class="lx-reader-nav">${ch.prev ? `<a class="btn btn-soft" href="${chapterHref(b.id, ch.prev.id)}">${icon("arrow-left")}<span>${ch.prev.n != null ? `${ch.prev.n}. ` : ""}${esc(ch.prev.title)}</span></a>` : "<span></span>"}
                ${ch.next ? `<a class="btn btn-primary" href="${chapterHref(b.id, ch.next.id)}"><span>${ch.next.n != null ? `${ch.next.n}. ` : ""}${esc(ch.next.title)}</span>${icon("arrow-right")}</a>` : `<a class="btn btn-soft" href="#/app/learn/book/${b.id}">${icon("book")}<span>Back to contents</span></a>`}</div>
              ${bookAttribution(b, { full: true })}
            </footer>
          </article>`;
        // Section anchors match the build's section ids.
        R.$$("[data-chbody] h2", view).forEach((h) => { h.id = `sec-${secSlug(h.textContent)}`; h.tabIndex = -1; });
      };
      draw();
      const body = () => R.$("[data-chbody]", view);
      const jump = (id, focus = true) => { const h = R.$(`#sec-${CSS.escape(id)}`, view); if (!h) return; h.scrollIntoView({ block: "start", behavior: R.reducedMotion?.() ? "auto" : "smooth" }); if (focus) h.focus({ preventScroll: true }); };
      const fraction = () => { const el = body(); if (!el) return 0; const r = el.getBoundingClientRect(), h = r.height - window.innerHeight * 0.6; return h <= 0 ? 1 : Math.max(0, Math.min(1, -r.top / h)); };
      const current = () => { let cur = null; for (const h of R.$$("[data-chbody] h2", view)) if (h.getBoundingClientRect().top < 120) cur = h; return cur; };
      const updatePill = () => { const el = R.$("[data-readpill]", view); if (el) el.innerHTML = readPill(readState(b.id, ch.id)); };
      let ticking = false, lastSave = 0;
      const onScroll = () => {
        if (!view.isConnected) return window.removeEventListener("scroll", onScroll);
        if (ticking) return; ticking = true;
        requestAnimationFrame(() => {
          ticking = false;
          const f = fraction(), r = rec();
          if (f > r.pct + 0.01) { r.pct = Math.round(f * 100) / 100; r.updatedAt = now(); if (f >= READ_DONE && !r.done) { r.done = true; r.doneAt = now(); R.save(); draw(); return; } if (Date.now() - lastSave > 1500) { lastSave = Date.now(); R.save(); } updatePill(); }
        });
      };
      window.addEventListener("scroll", onScroll, { passive: true });
      if (ctx.query.s) requestAnimationFrame(() => jump(ctx.query.s));
      else R.$("#lxChTitle", view)?.focus({ preventScroll: true });
      if (!saved) { rec(); R.save(); }
      view.addEventListener("click", (e) => {
        const t = e.target;
        const j = t.closest("[data-jump]"); if (j) return jump(j.dataset.jump);
        if (t.closest("[data-resume]")) { const el = body(), r = readState(b.id, ch.id); if (el && r) { const top = el.getBoundingClientRect().top + window.scrollY, h = el.offsetHeight - window.innerHeight * 0.6; window.scrollTo({ top: top + r.pct * Math.max(0, h), behavior: R.reducedMotion?.() ? "auto" : "smooth" }); } t.closest(".lx-resume")?.remove(); return; }
        if (t.closest("[data-mark-read]")) { const r = rec(); r.done = true; r.pct = Math.max(r.pct, 1); r.doneAt = r.updatedAt = now(); R.save(); R.toast("Chapter marked as read.", { icon: "check" }); return draw(); }
        if (t.closest("[data-bookmark-sec]")) {
          const h = current(), sec = h ? h.id.replace(/^sec-/, "") : null, label = h ? h.textContent.trim() : ch.title;
          const id = `${b.id}/${ch.id}#${sec || ""}`, list = bookMarks(), i = list.findIndex((m) => m.id === id);
          if (i >= 0) list.splice(i, 1); else list.unshift({ id, book: b.id, chapter: ch.id, section: sec, label, title: `${b.title}${ch.n != null ? `, chapter ${ch.n}` : ""}`, at: now() });
          list.splice(50); R.save(); R.toast(i >= 0 ? `Bookmark removed: ${label}.` : `Bookmarked “${label}”. Find it on the textbook's contents page.`, { icon: "bookmark" });
        }
      });
    }).catch(() => { if (view.isConnected) view.innerHTML = ui.empty({ icon: "refresh", title: "Couldn't load this chapter", body: "Check your connection and try again.", action: ui.btn("Try again", { attrs: "data-retry" }) }); view.addEventListener("click", (e) => { if (e.target.closest("[data-retry]")) R.refresh(); }); });
  }
  const bookLinksHTML = (topicId, { card }) => {
    const links = R.library.topicBooks(topicId);
    if (!links.length) return "";
    const items = links.map((l) => `<a class="lx-ext is-internal" href="${chapterHref(l.book, l.chapter)}">${icon("book")}<span><b>${esc(l.title)}</b><small>${esc(l.bookTitle)} · ${readState(l.book, l.chapter)?.done ? "read" : "read in Recalro"}</small></span></a>`).join("");
    return card ? `<section class="card lx-card"><h2>Read in the textbook</h2><p class="muted small">Open textbook chapters on this topic, inside Recalro.</p><div class="lx-reading">${items}</div></section>` : `<div class="lx-reading"><b>Read in the textbook</b>${items}</div>`;
  };

  /* ---------------- Visual teaching components (app/viz.js, loaded on demand) ---------------- */
  let vizPromise = null;
  const ensureViz = () => (R.viz ? Promise.resolve() : (vizPromise = vizPromise || new Promise((resolve, reject) => {
    const sc = document.createElement("script"); sc.src = "app/viz.js"; sc.async = true;
    sc.onload = () => resolve(); sc.onerror = () => { vizPromise = null; reject(new Error("Interactive components failed to load")); };
    document.head.append(sc);
  })));
  /* A guided task is met when every key in "when" matches the widget's state: a number (±0.5%), [min, max], true/false or text. */
  const taskMet = (when, st) => !!when && Object.entries(when).every(([k, want]) => {
    const v = st?.[k];
    if (Array.isArray(want)) return typeof v === "number" && v >= want[0] - 1e-9 && v <= want[1] + 1e-9;
    if (typeof want === "number") return typeof v === "number" && Math.abs(v - want) <= Math.max(1e-6, Math.abs(want) * 0.005);
    return v === want;
  });

  /* ---------------- Curriculum: a course (Recalro or institutional) or, failing that, the subject ---------------- */
  function curriculumFor(topic, courseId) {
    if (topic.ai || !R.library.ready()) return null;
    const ix = R.library.index();
    const course = (courseId && R.library.course(courseId)) || (ix.topicCourses?.[topic.id] || []).map((id) => R.library.course(id)).find(Boolean);
    if (course && course.units.some((u) => u.topics.includes(topic.id))) return { kind: "course", id: course.id, title: course.code ? `${course.code} · ${course.title}` : course.title, route: `learn/course/${course.id}`, units: course.units.map((u) => ({ title: u.title, topics: u.topics, planned: u.planned || [] })) };
    const subj = R.library.subject(topic.subject);
    if (!subj) return null;
    return { kind: "subject", id: subj.id, title: subj.title, route: `learn/subject/${subj.id}`, units: subj.modules.filter((m) => m.topics.length).map((m) => ({ title: m.title, topics: m.topics, planned: [] })) };
  }
  const STATE_WEIGHT = { new: 0, viewed: 0.15, completed: 0.4, understood: 0.7, retained: 0.85, mastered: 1 };
  function curriculumProgress(cur) {
    const ids = cur.units.flatMap((u) => u.topics), ps = ids.map((id) => topicProgress(id));
    const minutes = ids.reduce((n, id) => n + (R.library.topicSummary(id)?.estMinutes || 0), 0);
    return { total: ids.length, planned: cur.units.reduce((n, u) => n + u.planned.length, 0), completed: ps.filter((p) => STATE_WEIGHT[p.state] >= 0.4).length, understood: ps.filter((p) => STATE_WEIGHT[p.state] >= 0.7).length, mastered: ps.filter((p) => p.state === "mastered").length, pct: ids.length ? Math.round((ps.reduce((n, p) => n + STATE_WEIGHT[p.state], 0) / ids.length) * 100) : 0, minutes, ids };
  }
  const nextInCurriculum = (cur, id, dir = 1) => { const ids = cur.units.flatMap((u) => u.topics), i = ids.indexOf(id); return i >= 0 ? ids[i + dir] || null : null; };
  const lessonHref = (id, cur) => `#/app/learn/lesson/${id}${cur?.kind === "course" ? `?course=${encodeURIComponent(cur.id)}` : ""}`;

  /* ======================= Lesson player ======================= */
  function renderPlayer(view, ctx, kind, id) {
    view.innerHTML = libraryLoading();
    getTopic(kind, id).then((topic) => {
      if (!view.isConnected) return;
      if (!topic) { view.innerHTML = ui.empty({ icon: "book", title: kind === "ai" ? "This AI lesson isn't saved on this device" : "This lesson isn't available", body: kind === "ai" ? "Recalro keeps your 12 most recent AI lessons and up to 20 lessons saved from the tutor." : "It may not have been published yet.", action: ui.link("Back to Learn", "learn") }); return; }
      Player(view, ctx, topic);
    }).catch(() => { if (view.isConnected) view.innerHTML = ui.empty({ icon: "refresh", title: "Couldn't load this lesson", body: "Check your connection and try again.", action: ui.btn("Try again", { attrs: "data-retry" }) }); view.addEventListener("click", (e) => { if (e.target.closest("[data-retry]")) R.refresh(); }); });
  }

  function Player(view, ctx, topic) {
    const steps = buildSteps(topic), items = new Map(topic.items.map((i) => [i.id, i]));
    const sess = getSession(topic, true);
    sess.stepCount = steps.length;
    const q = ctx.query;
    if (q.step != null && steps[+q.step]) sess.step = +q.step;
    else if (q.block != null) { const i = steps.findIndex((s) => s.block === +q.block); if (i >= 0) sess.step = i; }
    else if (q.item) { const i = steps.findIndex((s) => s.item === q.item); if (i >= 0) sess.step = i; }
    sess.step = Math.max(0, Math.min(steps.length - 1, sess.step || 0));
    sess.seen = Math.max(sess.seen || 0, sess.step);
    touch(sess);
    const picked = {}; // transient selections before "Check answer"
    const cur = curriculumFor(topic, q.course);
    const ws = (L().workspace = L().workspace || { collapsed: false });
    let notesOpen = false, widget = null;
    view.classList.toggle("lx-wide", !!cur);
    const bookmarks = () => (L().bookmarks = L().bookmarks || []);
    const bookmarked = () => bookmarks().some((b) => b.topic === topic.id && b.step === sess.step);
    const vizState = (bi) => { sess.viz = sess.viz || {}; return (sess.viz[bi] = sess.viz[bi] || { done: [], activity: false }); };

    function curriculumHTML() {
      if (!cur) return "";
      const pr = curriculumProgress(cur);
      return `<div class="lx-cur-head"><a href="#/app/${cur.route}" class="lx-cur-title">${esc(cur.title)}</a>
          ${ui.progress(pr.pct, { label: `Course progress ${pr.pct}%` })}
          <small>${pr.completed} of ${R.plural(pr.total, "lesson")} completed · ${pr.mastered} mastered${pr.minutes ? ` · about ${Math.round(pr.minutes / 6) / 10} h` : ""}</small></div>
        <ol class="lx-cur">${cur.units.map((u, ui2) => { const done = u.topics.filter((id) => STATE_WEIGHT[topicProgress(id).state] >= 0.4).length; const open = u.topics.includes(topic.id); return `<li class="lx-cur-mod ${open ? "is-open" : ""}"><details ${open ? "open" : ""}><summary><span class="lx-cur-n">${ui2 + 1}</span><b>${esc(u.title)}</b><small>${u.topics.length ? `${done}/${u.topics.length}` : "Planned"}</small></summary>
          <ul>${u.topics.map((id) => { const p = topicProgress(id), here = id === topic.id, t = R.library.topicSummary(id); return `<li class="lx-cur-topic is-${p.state} ${here ? "is-here" : ""}"><a href="${lessonHref(id, cur)}" ${here ? 'aria-current="page"' : ""}>${icon(STATE[p.state].icon)}<span>${esc(t?.title || id)}</span><small>${t?.estMinutes || ""}${t?.estMinutes ? " min" : ""}</small></a>
              ${here ? `<ol class="lx-cur-steps">${steps.map((st2, i) => ["explain", "visual", "worked", "assess"].includes(st2.type) ? `<li class="${i === sess.step ? "is-on" : i <= (sess.seen || 0) ? "is-seen" : ""}"><button type="button" data-step="${i}">${esc(st2.label)}</button></li>` : "").join("")}</ol>` : ""}</li>`; }).join("")}
            ${u.planned.map((title) => `<li class="lx-cur-topic is-planned"><a href="#/app/learn/search?q=${encodeURIComponent(title)}" title="Not written yet: search or ask AI to teach it">${icon("clock")}<span>${esc(title)}</span><small>Not written yet</small></a></li>`).join("")}</ul></details></li>`; }).join("")}</ol>`;
    }
    const inMastery = () => steps[sess.step]?.type === "assess" && !!sess.assess && !sess.assess.finishedAt;
    // Code blocks in lessons (rendered by R.md) carry a Copy button; the tutor page has its own handler.
    async function copyCode(btn) {
      const text = btn.closest(".md-code")?.querySelector("code")?.textContent || "";
      try { await navigator.clipboard.writeText(text); }
      catch { const ta = document.createElement("textarea"); ta.value = text; ta.style.position = "fixed"; ta.style.opacity = "0"; document.body.append(ta); ta.select(); document.execCommand("copy"); ta.remove(); }
      R.toast("Code copied.", { icon: "copy" });
    }
    /* Follow-up questions open in a sheet over the lesson, so the student never loses their place.
       Each question is one Recalro AI tutor request; answers are labelled as unreviewed AI. */
    function openFollowUp(prefill = "") {
      const step = steps[sess.step], list = (sess.followups = sess.followups || []);
      const stepText = (R.$("#lxStep", view)?.innerText || "").replace(/\s+/g, " ").trim().slice(0, 1500);
      const isQuestion = ["check", "practice"].includes(step.type) && !sess.answers[step.item]?.tries?.length;
      const msgHTML = (m) => m.role === "user" ? `<div class="lx-fu-q"><p>${esc(m.content)}</p></div>` : `<div class="lx-fu-a ${m.error ? "is-error" : ""}">${m.error ? `<p>${icon("info")} ${esc(m.content)}</p>` : `<span class="lx-badge is-ai">${icon("sparkles")}Recalro AI · not reviewed</span><div class="lx-md">${R.md(m.content)}</div>`}</div>`;
      R.sheet({ title: "Ask about this step", cls: "lx-fu-sheet", body: `
        <p class="muted small">${esc(topic.title)} · ${esc(step.label)}. You'll stay on this step.</p>
        <div class="lx-fu-thread" data-fu-thread aria-live="polite">${list.map(msgHTML).join("") || `<p class="muted small" data-fu-empty>Ask anything you're unsure about, for example "Why is that step allowed?" or "Can you give another example?"${isQuestion ? " The tutor will give hints for the question on screen rather than the answer." : ""}</p>`}</div>
        <form class="lx-fu-form" data-fu-form><label for="lxFuText" class="sr-only">Your question</label><textarea id="lxFuText" rows="2" maxlength="1500" placeholder="Type your question…" required>${esc(prefill)}</textarea>
          <button type="submit" class="btn btn-primary btn-sm">${icon("arrow-up")}<span>Ask</span></button></form>
        <p class="lx-ai-note">${icon("info")}<span>Each question uses one of your daily Recalro AI requests. Answers are AI-generated and not reviewed.</span> <a href="${tutorHref(`I'm learning "${topic.title}" (step: ${step.label}). Help me with this part.`)}">Open the full tutor</a></p>`,
        onOpen: (d) => {
          const thread = R.$("[data-fu-thread]", d), form = R.$("[data-fu-form]", d), ta = R.$("textarea", form), btn = R.$("button", form);
          const scroll = () => { thread.scrollTop = thread.scrollHeight; };
          R.math?.render?.(thread); scroll();
          form.addEventListener("submit", async (e) => {
            e.preventDefault();
            const text = ta.value.trim(); if (!text || btn.disabled) return;
            R.$("[data-fu-empty]", thread)?.remove();
            list.push({ role: "user", content: text }); thread.insertAdjacentHTML("beforeend", msgHTML(list[list.length - 1]));
            ta.value = ""; btn.disabled = true; btn.classList.add("is-loading"); scroll();
            let reply;
            try {
              if (navigator.onLine === false) throw Object.assign(new Error("You're offline. Your question is kept here; ask again when you're connected."), { keep: true });
              const primer = `I'm studying the lesson "${topic.title}"${topic.ai ? " (an AI-generated lesson)" : ""}. I'm on the step "${step.label}". This is what the step shows:\n\n${stepText}${isQuestion ? "\n\nThis step contains a question I have to answer myself: give hints and explain the idea, but do not tell me which option or value is correct." : ""}`;
              const history = [{ role: "user", content: primer }, { role: "assistant", content: "Understood. What would you like to know?" }, ...list.slice(0, -1).filter((m) => !m.error).slice(-8)];
              const res = await fetch("/api/tutor", { method: "POST", headers: { "Content-Type": "application/json", ...(await authHeaders()) }, body: JSON.stringify({ message: text, subject: topic.subjectTitle || R.library.subject?.(topic.subject)?.title || topic.title, mode: "ask", history }) }).catch(() => { throw new Error("The connection dropped before the tutor answered. Try again."); });
              const data = await res.json().catch(() => ({}));
              if (!res.ok) throw new Error(res.status === 401 ? "Sign in to ask the tutor." : res.status === 429 ? "You've reached today's Recalro AI limit. It resets tomorrow; the lesson itself keeps working." : data.error || "The tutor couldn't answer right now. Try again in a moment.");
              reply = { role: "assistant", content: String(data.answer || "").slice(0, 8000) };
            } catch (err) { reply = { role: "assistant", content: err.message, error: true }; if (err.keep) ta.value = text; }
            list.push(reply); list.splice(0, Math.max(0, list.length - 20)); touch(sess);
            thread.insertAdjacentHTML("beforeend", msgHTML(reply)); R.math?.render?.(thread);
            btn.disabled = false; btn.classList.remove("is-loading"); scroll(); ta.focus();
          });
          ta.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); form.requestSubmit(); } });
          setTimeout(() => ta.focus(), 50);
        } });
    }
    function openCurriculumSheet() {
      R.sheet({ title: "Curriculum", cls: "lx-cur-sheet", body: `<div class="lx-cur-wrap">${curriculumHTML()}</div>`, onOpen: (d) => {
        d.addEventListener("click", (e) => { const b = e.target.closest("[data-step]"); if (b) { d.close(); go(+b.dataset.step); } else if (e.target.closest("a")) d.close(); });
        d.querySelector("[aria-current='page']")?.scrollIntoView({ block: "center" });
      } });
    }
    function mountVisual(step) {
      widget?.destroy?.(); widget = null;
      if (step.type !== "visual") return;
      const el = R.$("[data-viz]", view), b = topic.lesson.blocks[step.block], vs = vizState(step.block);
      if (!el) return;
      ensureViz().then(() => {
        if (!el.isConnected) return;
        widget = R.viz.mount(el, b, {
          onState: (st) => {
            let changed = false;
            (b.tasks || []).forEach((task, i) => { if (!vs.done.includes(i) && taskMet(task.when, st)) { vs.done.push(i); changed = true; } });
            if (changed) { updateTasks(step.block); finishActivity(step.block); }
          },
          onActivity: () => { if (!(b.tasks || []).some((t) => t.when)) finishActivity(step.block, true); },
        });
      }).catch(() => { el.innerHTML = `<p class="muted small">${icon("info")} The interactive couldn't load. The text description below covers the same idea.</p>`; });
    }
    function finishActivity(bi, force) {
      const b = topic.lesson.blocks[bi], vs = vizState(bi), tasks = (b.tasks || []).filter((t) => t.when);
      if (vs.activity || !(force || (tasks.length && vs.done.length >= tasks.length))) return touch(sess);
      vs.activity = true;
      const before = R.state.activity.some((a) => a.t === "lesson" && a.kind === "activity" && a.topic === topic.id && a.block === bi);
      // Exploring earns a little XP once, but never counts as an answer or as evidence of understanding.
      R.record({ t: "lesson", kind: "activity", topic: topic.id, block: bi, widget: b.widget, libSubject: topic.subject, ai: !!topic.ai, xp: before ? 0 : 5 });
      updateTasks(bi);
    }
    function tasksHTML(bi) {
      const b = topic.lesson.blocks[bi], vs = vizState(bi), tasks = b.tasks || [];
      if (!tasks.length) return "";
      return `<div class="lx-tasks" data-tasks><h3>${icon("target")}Try this</h3><ol>${tasks.map((t, i) => { const done = vs.done.includes(i); return `<li class="${done ? "is-done" : ""}">${icon(done ? "check-circle" : "target")}<div><span>${mdi(t.prompt)}</span>${done && t.observe ? `<p class="lx-observe">${mdi(t.observe)}</p>` : ""}</div></li>`; }).join("")}</ol>
        ${vs.activity && tasks.some((t) => t.when) ? `<p class="lx-note">${icon("check")}Explored. Exploring builds intuition; the questions that follow check your understanding.</p>` : ""}</div>`;
    }
    function updateTasks(bi) { const box = R.$("[data-tasks]", view); if (box && steps[sess.step]?.block === bi) { box.outerHTML = tasksHTML(bi); R.math?.render?.(view); } }

    function draw(focusTop = true) {
      const step = steps[sess.step], block = topic.lesson.blocks[step.block], stage = stageOf(step.type);
      const stageIdx = STAGES.findIndex(([s]) => s === stage);
      const prevT = cur && nextInCurriculum(cur, topic.id, -1), nextT = cur && nextInCurriculum(cur, topic.id, 1);
      const note = L().notes?.[topic.id]?.text || "";
      view.innerHTML = `<div class="lx-ws ${cur ? "has-cur" : ""} ${ws.collapsed ? "is-collapsed" : ""}">
        ${cur ? `<aside class="lx-ws-side" aria-label="Curriculum">${curriculumHTML()}</aside>` : ""}
        <div class="lx-player">
          <header class="lx-ph">
            <a class="lx-back" href="#/app/${topic.ai ? "learn" : `learn/topic/${topic.id}`}">${icon("chevron-left")}<span>${esc(topic.title)}</span></a>
            ${reviewBadge(topic)}
          </header>
          <div class="lx-ws-bar" role="toolbar" aria-label="Lesson tools">
            ${cur ? `<button type="button" class="btn btn-ghost btn-sm" data-curr aria-expanded="${!ws.collapsed}">${icon("map")}<span>Curriculum</span></button>` : ""}
            <button type="button" class="btn btn-ghost btn-sm" data-bookmark aria-pressed="${bookmarked()}">${icon("bookmark")}<span>${bookmarked() ? "Bookmarked" : "Bookmark"}</span></button>
            <button type="button" class="btn btn-ghost btn-sm" data-notes aria-expanded="${notesOpen}" aria-controls="lxNotes">${icon("note")}<span>Notes${note ? " ·" : ""}</span></button>
            <button type="button" class="btn btn-ghost btn-sm" data-followup ${inMastery() ? 'disabled aria-disabled="true" title="Paused during the mastery check"' : ""}>${icon("sparkles")}<span>${inMastery() ? "Tutor paused" : "Ask a question"}</span></button>
          </div>
          ${notesOpen ? `<div class="lx-notes" id="lxNotes"><label for="lxNoteText">My notes on ${esc(topic.title)}</label><textarea id="lxNoteText" rows="5" placeholder="Write what you want to remember, in your own words.">${esc(note)}</textarea><small>Saved automatically to your account.</small></div>` : ""}
          ${topic.ai ? `<p class="lx-ai-note is-banner">${icon("sparkles")}<span><b>AI-generated lesson.</b> Not reviewed by an academic, so it may contain mistakes. Check important facts against your course materials.${topic.uncertainty ? ` <em>Note from Recalro AI: ${esc(topic.uncertainty)}</em>` : ""}</span></p>` : ""}
          <nav class="lx-stages" aria-label="Lesson stages">${STAGES.filter(([s]) => steps.some((x) => stageOf(x.type) === s)).map(([s, label]) => { const i = STAGES.findIndex(([x]) => x === s); return `<button type="button" class="lx-stage ${s === stage ? "is-on" : i < stageIdx ? "is-past" : ""}" data-stage="${s}" ${s === stage ? 'aria-current="step"' : ""}>${label}</button>`; }).join("")}</nav>
          ${ui.progress(Math.round(((sess.step + 1) / steps.length) * 100), { label: `Step ${sess.step + 1} of ${steps.length}` })}
          <p class="lx-stepno">Step ${sess.step + 1} of ${steps.length} · ${esc(step.label)}</p>
          <article class="lx-step lx-step-${step.type}" id="lxStep" tabindex="-1">${stepHTML(step, block)}</article>
          <footer class="lx-nav">
            <button type="button" class="btn btn-ghost" data-prev ${sess.step === 0 ? "disabled" : ""}>${icon("arrow-left")}<span>Back</span></button>
            ${navNext(step)}
          </footer>
          ${cur && (prevT || nextT) ? `<nav class="lx-lessons" aria-label="Other lessons in ${esc(cur.title)}">${prevT ? `<a href="${lessonHref(prevT, cur)}">${icon("chevron-left")}<span><small>Previous lesson</small>${esc(topicTitle(prevT))}</span></a>` : "<span></span>"}${nextT ? `<a class="is-next" href="${lessonHref(nextT, cur)}"><span><small>Next lesson</small>${esc(topicTitle(nextT))}</span>${icon("chevron-right")}</a>` : ""}</nav>` : ""}
        </div></div>`;
      if (focusTop) { window.scrollTo(0, 0); R.$("#lxStep", view)?.focus({ preventScroll: true }); }
      mountVisual(step);
    }
    function navNext(step) {
      if (step.type === "revise") return `<a class="btn btn-primary" href="#/app/${topic.ai ? "learn" : `learn/topic/${topic.id}`}">${icon("check")}<span>Finish</span></a>`;
      if (step.type === "assess" && sess.assess && !sess.assess.finishedAt) return "";
      const blocked = (step.type === "check" || step.type === "practice") && !sess.answers[step.item]?.tries?.length;
      return `<button type="button" class="btn ${blocked ? "btn-soft" : "btn-primary"}" data-next>${blocked ? "Skip" : "Next"}${icon("arrow-right")}</button>`;
    }

    function stepHTML(step, b) {
      if (step.type === "intro") return `<h1>${esc(topic.title)}</h1>
        <div class="lx-intro"><h2>What it is</h2>${md(b.what)}<h2>Why it matters</h2>${md(b.why)}
        ${(b.applications || []).length ? `<h2>Where it's used</h2><ul class="lx-list">${b.applications.map((a) => `<li>${mdi(a)}</li>`).join("")}</ul>` : ""}
        ${(b.outcomes || []).length ? `<h2>By the end you'll be able to</h2><ul class="lx-list is-check">${b.outcomes.map((a) => `<li>${mdi(a)}</li>`).join("")}</ul>` : ""}</div>`;
      if (step.type === "prereq") return `<h2>Before you start</h2>${b.note ? md(b.note) : ""}
        ${(topic.prerequisites || []).length ? `<ul class="lx-list">${topic.prerequisites.map((x) => typeof x === "string" ? `<li><a href="#/app/learn/topic/${x}">${esc(topicTitle(x))}</a></li>` : `<li><b>${esc(x.title)}</b>${x.why ? ` · ${esc(x.why)}` : ""} <a class="small" href="#/app/learn/search?q=${encodeURIComponent(x.title)}">Learn this</a></li>`).join("")}</ul>` : ""}
        <p class="muted small">Not sure about these? You can still continue; each idea is explained as you go.</p>`;
      if (step.type === "explain") {
        const lv = sess.level || "standard", has = { simpler: !!b.simpler, deeper: !!b.deeper };
        const body = lv === "simple" && b.simpler ? b.simpler : lv === "deeper" && b.deeper ? `${b.md}\n\n**Going deeper**\n\n${b.deeper}` : b.md;
        return `<h2>${esc(b.title || "Explanation")}</h2>
          ${has.simpler || has.deeper ? `<div class="lx-level">${ui.segmented("lxLevel", [["simple", "Beginner"], ["standard", "Standard"], ["deeper", "Advanced"]].filter(([v]) => v === "standard" || (v === "simple" ? has.simpler : has.deeper)), lv)}</div>` : ""}
          <div class="lx-md">${md(body)}</div>
          <p class="lx-ask"><button type="button" class="link-btn" data-followup data-ask="Can you explain this part another way, with a different example?">${icon("sparkles")}Still unclear? Ask about this step</button></p>`;
      }
      if (step.type === "check" || step.type === "practice") {
        const item = items.get(step.item), st = sess.answers[item.id];
        const simId = sess.similar?.[item.id], sim = simId && items.get(simId);
        const wrong = st?.tries?.length && !st.tries[st.tries.length - 1].correct;
        const candidate = wrong && !sim ? similarFor(topic, sess, item) : null;
        return `<h2>${step.type === "check" ? "Quick check" : esc(step.label)}</h2>
          ${step.type === "check" ? `<p class="muted small">A quick question to check the idea before moving on.</p>` : ""}
          ${itemHTML(item, st, { picked: picked[item.id] })}
          ${wrong ? `<div class="lx-after">${candidate ? `<button type="button" class="btn btn-primary" data-similar="${esc(item.id)}">${icon("target")}<span>Try a similar question</span></button>` : ""}
            <button type="button" class="btn btn-ghost" data-followup data-ask="I got this question wrong. Please explain the idea behind the correct answer simply, then give me one more example.">${icon("sparkles")}<span>Ask why</span></button></div>` : ""}
          ${sim ? `<div class="lx-similar"><h3>${icon("target")}Similar question</h3>${itemHTML(sim, sess.answers[sim.id], { picked: picked[sim.id] })}</div>` : ""}`;
      }
      if (step.type === "worked") {
        const shown = Math.min(sess.revealed?.[step.block] ?? 0, b.steps.length), all = shown >= b.steps.length;
        return `<h2>${esc(b.title || "Worked example")}</h2>
          <div class="lx-problem"><b>Problem</b>${md(b.problem)}</div>
          ${(b.given || []).length || b.find || b.formula ? `<dl class="lx-given">${(b.given || []).length ? `<div><dt>Given</dt><dd>${b.given.map(mdi).join("<br>")}</dd></div>` : ""}${b.find ? `<div><dt>Find</dt><dd>${mdi(b.find)}</dd></div>` : ""}${b.formula ? `<div><dt>Use</dt><dd>${mdi(b.formula)}</dd></div>` : ""}</dl>` : ""}
          <p class="muted small">Try it yourself first, then reveal one step at a time.</p>
          <ol class="lx-wsteps">${b.steps.slice(0, shown).map((s) => `<li>${mdi(s)}</li>`).join("")}</ol>
          ${all ? `<div class="lx-answer"><b>Answer</b>${md(b.answer)}</div>${(b.pitfalls || []).length ? `<div class="lx-pitfall"><b>${icon("info")}Common mistake</b><ul>${b.pitfalls.map((x) => `<li>${mdi(x)}</li>`).join("")}</ul></div>` : ""}`
            : `<div class="lx-reveal"><button type="button" class="btn btn-soft" data-reveal>${icon("eye")}<span>${shown ? "Next step" : "Show the first step"}</span></button><button type="button" class="btn btn-ghost btn-sm" data-reveal-all>Show full solution</button></div>`}`;
      }
      if (step.type === "visual") return `<h2>${esc(b.title || "Explore")}</h2>
          ${b.intro ? `<div class="lx-md">${md(b.intro)}</div>` : ""}
          <figure class="lx-viz" aria-label="${esc(b.title || "Interactive")}"><div data-viz class="lx-viz-host">${libraryLoading()}</div>
            ${b.caption ? `<figcaption>${mdi(b.caption)}</figcaption>` : ""}</figure>
          ${tasksHTML(step.block)}
          ${(b.assumptions || []).length ? `<details class="lx-assume"><summary>${icon("info")}Model assumptions and limits</summary><ul>${b.assumptions.map((a) => `<li>${mdi(a)}</li>`).join("")}</ul></details>` : ""}
          <details class="lx-alt"><summary>${icon("eye")}Text description</summary>${md(b.alt)}</details>
          ${b.after ? `<div class="lx-md">${md(b.after)}</div>` : ""}`;
      if (step.type === "assess") return assessHTML(b);
      if (step.type === "revise") return reviseHTML();
      return "";
    }

    /* ---------- Mastery check ---------- */
    function startAssess() {
      const b = topic.lesson.blocks.find((x) => x.type === "assess");
      const usedAsSimilar = new Set(Object.values(sess.similar || {}));
      let pool = topic.items.filter((i) => i.use === "assess");
      if (pool.filter((i) => !usedAsSimilar.has(i.id)).length >= b.count) pool = pool.filter((i) => !usedAsSimilar.has(i.id));
      sess.assess = { ids: shuffle(pool).slice(0, b.count).map((i) => i.id), answers: {}, index: 0, startedAt: now(), finishedAt: null };
      touch(sess); draw();
    }
    function assessHTML(b) {
      const a = sess.assess;
      const p = topicProgress(topic.id, topic);
      if (!a) return `<h2>Mastery check</h2>
        <p>${b.count} questions on everything in this lesson. No hints, and you'll see the answers at the end.</p>
        <ul class="lx-list"><li>Score 80% or more to show you <b>understand</b> this topic.</li><li>Pass again on a later day to <b>master</b> it.</li></ul>
        ${p.assessments.length ? `<p class="muted small">Previous attempts: ${p.assessments.slice(-3).map((x) => `${x.score}/${x.total}`).join(", ")}</p>` : ""}
        <button type="button" class="btn btn-primary btn-lg" data-assess-start>${icon("target")}<span>Start the mastery check</span></button>`;
      if (!a.finishedAt) {
        const item = items.get(a.ids[a.index]), val = a.answers[item.id];
        const all = a.ids.every((id) => a.answers[id] !== undefined && a.answers[id] !== "");
        return `<h2>Mastery check <span class="lx-qn">${a.index + 1} / ${a.ids.length}</span></h2>
          <div class="lx-dots">${a.ids.map((id, i) => `<button type="button" class="lx-dot ${i === a.index ? "is-on" : ""} ${a.answers[id] !== undefined ? "is-done" : ""}" data-goto="${i}" aria-label="Question ${i + 1}${a.answers[id] !== undefined ? ", answered" : ""}"></button>`).join("")}</div>
          ${itemHTML(item, null, { mode: "assess", picked: val })}
          <div class="lx-assess-nav"><button type="button" class="btn btn-ghost" data-aprev ${a.index === 0 ? "disabled" : ""}>${icon("arrow-left")}<span>Previous</span></button>
          ${a.index < a.ids.length - 1 ? `<button type="button" class="btn btn-primary" data-anext>Next${icon("arrow-right")}</button>` : `<button type="button" class="btn btn-primary" data-asubmit ${all ? "" : 'aria-disabled="true"'}>${icon("check")}<span>Submit answers</span></button>`}</div>`;
      }
      const res = a.results, pct = Math.round((a.score / a.total) * 100), passed = a.score / a.total >= PASS;
      const weakIds = [...new Set(res.filter((r) => !r.correct).flatMap((r) => items.get(r.id)?.concepts || []))];
      return `<div class="lx-result ${passed ? "is-pass" : "is-fail"}">${ui.ring(pct, { size: 96, stroke: 9, label: `${pct}%`, aria: `Score ${pct}%` })}
          <div><h2>${passed ? "You've shown you understand this." : "Not there yet, and that's useful to know."}</h2><p>${a.score} of ${a.total} correct. ${passed ? "Come back on another day and pass again to master it." : "Review the parts below, then try a fresh set of questions."}</p></div></div>
        ${weakIds.length ? `<div class="lx-weakbox"><b>Focus on:</b> ${weakIds.map((c) => esc(topic.concepts.find((x) => x.id === c)?.title || c)).join(", ")}</div>` : ""}
        <ol class="lx-review">${res.map((r) => { const it = items.get(r.id); return `<li class="${r.correct ? "is-ok" : "is-bad"}"><div class="lx-prompt">${md(it.prompt)}</div><p>${icon(r.correct ? "check-circle" : "x")}Your answer: ${r.value === undefined || r.value === "" ? "<i>Not answered</i>" : answerText(it, r.value)}</p>${r.correct ? "" : `<p class="lx-right">Correct: ${correctText(it)}</p>`}<details ${r.correct ? "" : "open"}><summary>Explanation</summary>${md(it.explanation)}</details></li>`; }).join("")}</ol>
        <div class="lx-after"><button type="button" class="btn btn-soft" data-assess-start>${icon("refresh")}<span>Try a new set</span></button>${passed ? "" : `<button type="button" class="btn btn-ghost" data-goto-learn>${icon("book")}<span>Review the lesson</span></button>`}</div>`;
    }
    function submitAssess(anchor) {
      const a = sess.assess;
      const results = a.ids.map((id) => { const it = items.get(id), value = a.answers[id]; return { id, value, correct: grade(it, value) === true }; });
      const score = results.filter((r) => r.correct).length, total = results.length, passed = score / total >= PASS;
      const repeatToday = (id) => R.state.activity.some((x) => x.t === "learn" && x.item === id && R.dayKey(x.at) === R.dayKey());
      const passedToday = R.state.activity.some((x) => x.t === "lesson" && x.kind === "assess" && x.topic === topic.id && x.passed && R.dayKey(x.at) === R.dayKey());
      const entries = results.map((r) => ({ t: "learn", kind: "assess", topic: topic.id, item: r.id, concepts: items.get(r.id).concepts, correct: r.correct, assisted: false, repeat: repeatToday(r.id), xp: 0, libSubject: topic.subject, ai: !!topic.ai }));
      entries.push({ t: "lesson", kind: "assess", topic: topic.id, score, total, passed, xp: passed && !passedToday ? 25 : 0, libSubject: topic.subject, ai: !!topic.ai });
      Object.assign(a, { results, score, total, finishedAt: now() });
      sess.history = [...(sess.history || []), { at: a.finishedAt, score, total }].slice(-10);
      sess.updatedAt = now();
      R.record(entries, anchor);
      if (passed) { R.toast(`Mastery check passed: ${score}/${total}`, { icon: "award" }); R.burst?.(anchor, { count: 16, spread: 70 }); }
      draw();
    }

    /* ---------- Revise ---------- */
    function reviseHTML() {
      if (!sess.completedAt) {
        sess.completedAt = now();
        const before = R.state.activity.some((a) => a.t === "lesson" && a.kind === "complete" && a.topic === topic.id);
        R.record({ t: "lesson", kind: "complete", topic: topic.id, libSubject: topic.subject, ai: !!topic.ai, xp: before ? 0 : 20 });
      }
      const p = topicProgress(topic.id, topic), nc = (topic.flashcards || []).length, nv = (topic.vault || []).length, sc = cardsSaved(topic), sv = vaultSaved(topic);
      const chapters = topic.ai ? [] : R.library.chapterLinks(topic.id);
      const next = cur ? nextInCurriculum(cur, topic.id, 1) : null;
      return `<h2>Revise and save</h2>
        <div class="lx-progress-card">${statePill(p)}<p>${STATE[p.state].next}</p>${p.state === "completed" || p.state === "viewed" ? `<button type="button" class="btn btn-primary btn-sm" data-goto-assess>${icon("target")}<span>Take the mastery check</span></button>` : ""}</div>
        <h3>Key ideas</h3>
        <ul class="lx-concepts">${topic.concepts.filter((c) => c.definition).map((c) => `<li><div><b>${esc(c.title)}</b><small>${mdi(c.definition)}</small></div></li>`).join("") || topic.lesson.blocks.filter((b) => b.type === "intro").map((b) => `<li><div>${mdi(b.what)}</div></li>`).join("")}</ul>
        ${nc ? `<section class="lx-save"><div><h3>${icon("cards")}Flashcards (${nc})</h3><p>Add them to your review deck. Recalro schedules each card with spaced repetition so you see it just before you'd forget it.</p>
          <ul class="lx-cardlist">${topic.flashcards.map((c) => `<li><b>${mdi(c.front)}</b><span>${mdi(c.back)}</span></li>`).join("")}</ul></div>
          ${sc >= nc ? `<a class="btn btn-soft" href="#/app/review">${icon("check")}<span>In your deck · Review now</span></a>` : `<button type="button" class="btn btn-primary" data-save-cards>${icon("plus")}<span>Add ${nc - sc} flashcard${nc - sc === 1 ? "" : "s"} to my reviews</span></button>`}</section>` : ""}
        ${nv ? `<section class="lx-save"><div><h3>${icon("archive")}Formulas and definitions (${nv})</h3><ul class="lx-cardlist">${topic.vault.map((v) => `<li><b>${esc(v.name)}</b><span>${v.formula ? R.texText(`$${v.formula}$`) + " · " : ""}${mdi(v.explanation)}</span></li>`).join("")}</ul></div>
          ${sv >= nv ? `<a class="btn btn-soft" href="#/app/vault">${icon("check")}<span>Saved · Open vault</span></a>` : `<button type="button" class="btn btn-soft" data-save-vault>${icon("bookmark")}<span>Save to Knowledge Vault</span></button>`}</section>` : ""}
        ${chapters.length ? `<section><h3>Read more</h3><div class="lx-reading">${chapters.map(readingLink).join("")}</div></section>` : ""}
        <div class="lx-after"><a class="btn btn-ghost" href="${tutorHref(`I've just studied "${topic.title}". Quiz me with three short questions, one at a time, and tell me what to revise.`)}">${icon("sparkles")}<span>Get quizzed by the tutor</span></a>${next ? `<a class="btn btn-soft" href="${lessonHref(next, cur)}">${icon("arrow-right")}<span>Next lesson: ${esc(topicTitle(next))}</span></a>` : ""}</div>`;
    }

    /* ---------- Events ---------- */
    const go = (i) => { sess.step = Math.max(0, Math.min(steps.length - 1, i)); sess.seen = Math.max(sess.seen || 0, sess.step); touch(sess); draw(); };
    view.addEventListener("click", (e) => {
      const t = e.target;
      if (t.closest("[data-viz]")) return; // interactive components handle their own controls
      const copyBtn = t.closest("[data-copy-code]"); if (copyBtn) return copyCode(copyBtn);
      const stepBtn = t.closest("[data-step]"); if (stepBtn) return go(+stepBtn.dataset.step);
      if (t.closest("[data-curr]")) { if (window.matchMedia("(max-width: 1023px)").matches) openCurriculumSheet(); else { ws.collapsed = !ws.collapsed; R.save(); draw(false); } return; }
      if (t.closest("[data-bookmark]")) {
        const list = bookmarks(), i = list.findIndex((b) => b.topic === topic.id && b.step === sess.step);
        if (i >= 0) list.splice(i, 1); else list.unshift({ id: R.uid(), topic: topic.id, step: sess.step, label: steps[sess.step].label, title: topic.title, course: cur?.kind === "course" ? cur.id : null, at: now() });
        list.splice(50); R.save(); R.toast(i >= 0 ? "Bookmark removed." : "Bookmarked. Find it on the Learn page.", { icon: "bookmark" }); return draw(false);
      }
      const fu = t.closest("[data-followup]"); if (fu) return inMastery() ? null : openFollowUp(fu.dataset.ask || "");
      if (t.closest("[data-notes]")) { notesOpen = !notesOpen; draw(false); if (notesOpen) R.$("#lxNoteText", view)?.focus(); return; }
      if (t.closest("[data-next]")) return go(sess.step + 1);
      if (t.closest("[data-prev]")) return go(sess.step - 1);
      const stage = t.closest("[data-stage]"); if (stage) return go(steps.findIndex((s) => stageOf(s.type) === stage.dataset.stage));
      const lvl = t.closest("[data-seg='lxLevel']"); if (lvl) { sess.level = lvl.dataset.value; touch(sess); return draw(false); }
      if (t.closest("[data-reveal]")) { const b = steps[sess.step].block; sess.revealed = { ...(sess.revealed || {}), [b]: (sess.revealed?.[b] || 0) + 1 }; touch(sess); return draw(false); }
      if (t.closest("[data-reveal-all]")) { const b = steps[sess.step].block; sess.revealed = { ...(sess.revealed || {}), [b]: 99 }; touch(sess); return draw(false); }
      const opt = t.closest(".lx-opt");
      if (opt && !opt.disabled) {
        const box = opt.closest("[data-item]"), itemId = box.dataset.item, item = items.get(itemId);
        const value = item.type === "mcq" ? Number(opt.dataset.opt) : opt.dataset.opt === "true";
        if (sess.assess && !sess.assess.finishedAt && steps[sess.step].type === "assess") { sess.assess.answers[itemId] = value; touch(sess); return draw(false); }
        picked[itemId] = value;
        R.$$(".lx-opt", box).forEach((b) => { const on = b === opt; b.classList.toggle("is-picked", on); b.setAttribute("aria-checked", String(on)); });
        R.$("[data-err]", box).hidden = true;
        return;
      }
      const hint = t.closest("[data-hint]");
      if (hint) { const id = hint.closest("[data-item]").dataset.item; const st = (sess.answers[id] = sess.answers[id] || { tries: [], hint: false }); st.hint = true; touch(sess); return draw(false); }
      const check = t.closest("[data-check]");
      if (check) {
        const box = check.closest("[data-item]"), item = items.get(box.dataset.item), value = readValue(box, item);
        const err = R.$("[data-err]", box);
        if (value === null) { err.hidden = false; err.textContent = item.type === "mcq" || item.type === "truefalse" ? "Choose an answer first." : "Type an answer first."; return; }
        if (item.type === "numeric" && parseNum(value) === null) { err.hidden = false; err.textContent = "Enter a number, for example 12.5"; return; }
        delete picked[item.id];
        recordAnswer(topic, sess, item, value, steps[sess.step].type === "check" ? "check" : "practice", check);
        R.save();
        draw(false);
        R.$(`[data-item="${CSS.escape(item.id)}"] .lx-fb`, view)?.scrollIntoView({ block: "nearest", behavior: R.reducedMotion?.() ? "auto" : "smooth" });
        return;
      }
      const simBtn = t.closest("[data-similar]");
      if (simBtn) { const item = items.get(simBtn.dataset.similar), sim = similarFor(topic, sess, item); if (sim) { sess.similar = { ...(sess.similar || {}), [item.id]: sim.id }; touch(sess); draw(false); R.$(".lx-similar", view)?.scrollIntoView({ block: "start", behavior: "smooth" }); } return; }
      if (t.closest("[data-assess-start]")) return startAssess();
      const dot = t.closest("[data-goto]"); if (dot && sess.assess) { sess.assess.index = +dot.dataset.goto; touch(sess); return draw(false); }
      if (t.closest("[data-anext]")) { const a = sess.assess, box = R.$("[data-item]", view), item = items.get(box.dataset.item); const v = readValue(box, item); if (v !== null) a.answers[item.id] = v; a.index = Math.min(a.ids.length - 1, a.index + 1); touch(sess); return draw(false); }
      if (t.closest("[data-aprev]")) { const a = sess.assess, box = R.$("[data-item]", view), item = items.get(box.dataset.item); const v = readValue(box, item); if (v !== null) a.answers[item.id] = v; a.index = Math.max(0, a.index - 1); touch(sess); return draw(false); }
      const sub = t.closest("[data-asubmit]");
      if (sub) {
        const a = sess.assess, box = R.$("[data-item]", view), item = items.get(box.dataset.item); const v = readValue(box, item); if (v !== null) a.answers[item.id] = v;
        const blank = a.ids.filter((id) => a.answers[id] === undefined || a.answers[id] === "").length;
        if (blank) R.confirm({ title: `${R.plural(blank, "question")} unanswered`, body: "Unanswered questions count as incorrect. Submit anyway?", confirmLabel: "Submit" }).then((ok) => { if (ok) submitAssess(sub); else { a.index = a.ids.findIndex((id) => a.answers[id] === undefined || a.answers[id] === ""); touch(sess); draw(false); } });
        else submitAssess(sub);
        return;
      }
      if (t.closest("[data-goto-learn]")) return go(steps.findIndex((s) => s.type === "explain"));
      if (t.closest("[data-goto-assess]")) return go(steps.findIndex((s) => s.type === "assess"));
      if (t.closest("[data-save-cards]")) { saveCards(topic, t.closest("[data-save-cards]")); return draw(false); }
      if (t.closest("[data-save-vault]")) { saveVault(topic, t.closest("[data-save-vault]")); return draw(false); }
    });
    // Notes save as you type.
    view.addEventListener("input", (e) => {
      if (e.target.id !== "lxNoteText") return;
      const notes = (L().notes = L().notes || {}); notes[topic.id] = { text: e.target.value.slice(0, 20000), updatedAt: now() };
      clearTimeout(view._n); view._n = setTimeout(() => R.save(), 500);
    });
    // Free-text answers in the mastery check are kept as you type.
    view.addEventListener("input", (e) => {
      const inp = e.target.closest("[data-free]");
      if (!inp || !sess.assess || sess.assess.finishedAt || steps[sess.step].type !== "assess") return;
      sess.assess.answers[inp.closest("[data-item]").dataset.item] = inp.value.trim();
      clearTimeout(view._t); view._t = setTimeout(() => touch(sess), 400);
    });
    view.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && e.target.closest("[data-free]")) { e.preventDefault(); const box = e.target.closest("[data-item]"); (R.$("[data-check]", box) || R.$("[data-anext]", view) || R.$("[data-asubmit]", view))?.click(); }
    });
    draw();
  }

  /* ======================= Dashboard + cross-feature hooks ======================= */
  function dashboardHTML() {
    return `<div class="fq-slot" data-fq-slot></div><section class="card dash-section lx-dash" id="lxDash" aria-labelledby="lxDashTitle">
      <div class="card-head"><div class="card-title"><h2 id="lxDashTitle">Learn something new</h2><p>Search any topic, or pick up where you left off.</p></div>${ui.link("Open Learn", "learn", { tone: "ghost", size: "sm", iconRight: "arrow-right" })}</div>
      ${searchBox("", { id: "dashLearnQ" })}
      <div id="lxDashBody">${libraryLoading()}</div></section>`;
  }
  function attachDashboard(view) {
    wireSearch(view);
    const fill = () => {
      const box = R.$("#lxDashBody", view); if (!box) return;
      const promo = R.$("[data-fq-slot]", view); if (promo) promo.innerHTML = R.formulas?.promoHTML?.() || "";
      const cont = continueList().slice(0, 2), weak = weakConcepts().slice(0, 2), subjects = R.library.ready() ? R.library.subjectsWithLessons().slice(0, 6) : [];
      const courses = R.library.ready() ? (R.library.index().courses || []).filter((c) => c.units.some((u) => u.topics.length)).slice(0, 2) : [];
      const popular = R.library.ready() ? Object.values(R.library.index().topics).slice(0, 4) : [];
      box.innerHTML = `
        ${cont.length ? `<h3 class="lx-dash-h">Continue learning</h3><div class="lx-cont">${cont.map(({ s, p }) => continueCard(s, p)).join("")}</div>` : ""}
        ${weak.length ? `<h3 class="lx-dash-h">Revisit</h3><ul class="lx-weak">${weak.map((w) => `<li><span>${icon("target")}</span><div><b>${esc(w.title)}</b><small>${esc(w.topicTitle)}</small></div><a class="btn btn-soft btn-sm" href="#/app/${lessonRoute(w.topic)}">Review</a></li>`).join("")}</ul>` : ""}
        ${subjects.length ? `<h3 class="lx-dash-h">Subjects</h3><div class="lx-chips">${subjects.map((s) => `<a class="lx-chip" href="#/app/learn/subject/${s.id}">${icon(s.icon || "book")}${esc(s.title)}</a>`).join("")}</div>` : ""}
        ${!cont.length && popular.length ? `<h3 class="lx-dash-h">Start with</h3><div class="lx-chips">${popular.map((t) => `<a class="lx-chip" href="#/app/learn/topic/${t.id}">${esc(t.title)}</a>`).join("")}</div>` : ""}
        ${courses.length ? `<h3 class="lx-dash-h">Courses</h3><div class="lx-courses">${courses.map(courseCard).join("")}</div>` : ""}
        ${!subjects.length && !cont.length ? `<p class="muted small">Reviewed lessons appear here as they're published. Search any topic to get an AI lesson (clearly labelled), or <a href="#/app/pastq">practise past questions</a>.</p>` : ""}`;
    };
    R.library.load().then(() => R.formulas?.load?.().catch(() => null)).then(fill).catch(() => { const box = R.$("#lxDashBody", view); if (box) box.innerHTML = `<p class="muted small">The library couldn't load. Search still offers AI lessons.</p>`; });
  }
  function recommendations() {
    const recs = [];
    const c = continueList()[0];
    if (c) recs.push({ icon: "book", tone: "teal", title: `Continue ${topicTitle(c.s.key)}`, body: STATE[c.p.state].next, action: { label: "Continue", route: lessonRoute(c.s.key) }, reason: "From your lesson progress" });
    const w = weakConcepts()[0];
    if (w) recs.push({ icon: "target", tone: "orange", title: `Revisit ${w.title}`, body: `You missed ${w.errors} of your last ${w.attempts} questions on this in ${w.topicTitle}.`, action: { label: "Review lesson", route: lessonRoute(w.topic) }, reason: "From your lesson answers" });
    return recs;
  }
  /* For Past Questions: the library lesson that teaches a question's concept, if any. */
  function pastqLink(course, concept) {
    const hit = R.library.ready() ? R.library.forPastq(course, concept) : null;
    return hit ? `<a class="btn btn-soft" href="#/app/learn/topic/${hit.topic}">${icon("book")}<span>Learn this concept</span></a>${R.formulas?.topicLink?.(hit.topic) || ""}` : "";
  }
  R.learn = { dashboardHTML, attachDashboard, recommendations, pastqLink, weakConcepts, topicProgress, continueList,
    // Shared with Quick Practice, the Exam Simulator, Exam Readiness and Save as Lesson (app/learn-practice.js, app/tutor.js).
    engine: { L, grade, itemHTML, readValue, recordAnswer, answerText, correctText, topicProgress, conceptStats, weakConcepts, evidence, statePill, STATE, reviewBadge, md, mdi, getTopic, topicTitle, lessonRoute, topicRoute, shuffle, fromAI, generateAI, savedFrom, authHeaders },
    _test: { grade, parseNum, normText, fromAI, buildSteps, conceptStats } };
})();
