/* ==========================================================================
   Past Questions (EKSU first) and the CBT workspace.
   Components:
     PastQuestionsHub (tabs: Courses · PDF Papers · Continue · My Mistakes · Performance)
     CourseLibrary (CourseSearch, CourseFilters, CourseCard) · CourseSetup
     CBTWorkspace (CBTQuestion, AnswerOption, ExaminationProgress,
     ExaminationTimer, FlagQuestion, QuestionNavigator/QuestionPalette,
     SubmissionConfirmation) · CorrectAnswerFeedback · IncorrectAnswerFeedback
     · ExplanationPanel · SimilarQuestionsPrompt · SimilarQuestionsSession ·
     ExaminationResults · AnswerReview · MistakeNotebook · PerformanceOverview
   Routes:  #/app/pastq[/continue|/mistakes|/performance] · pastq/course/<id>
            · pastq/run · pastq/result/<attempt>
   Data: the question bank is NOT bundled. Published (approved + verified)
   papers are fetched on demand from /data/pastq/. On localhost the private
   pilot (/__pilot/pastq/, tools/pilot-server.js) is tried first.
   Learner progress is stored in R.state.pastq and in the activity log
   (type "pastq"); question text never enters learner state.
   ========================================================================== */
(function () {
  "use strict";
  const R = window.R, ui = R.ui, esc = R.esc, icon = R.icon, D = window.RecalroPastQ;
  // The bundled demo set in pastq-data.js is a development fixture and is never shown.
  D.collections = []; D.questions = []; D.institutions = []; D.courses = [];
  const KEYS = ["A", "B", "C", "D"];
  const MIN = 60e3, DAY = 864e5, IMMEDIATE = 10 * MIN;
  R.content.minutes.pastq = 1.5; // estimated study time per answered question

  /* ---------- On-demand data (private pilot, local development only) ---------- */
  const PILOT_HOST = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
  // Published papers live in /data/pastq/ (deployed). On localhost the private pilot server is tried first.
  const BASES = PILOT_HOST ? ["/__pilot/pastq/", "/data/pastq/"] : ["/data/pastq/"];
  let BASE = BASES[0];
  const bank = { state: "idle", loaded: new Set(), pending: new Map(), notice: "", scope: "", indexPromise: null };
  const qmap = new Map();
  const getJSON = async (url) => { const r = await fetch(url, { cache: "no-store", credentials: "same-origin" }); if (!r.ok) throw Object.assign(new Error(`HTTP ${r.status}`), { status: r.status }); return r.json(); };
  function loadIndex() {
    if (bank.state === "ready" || bank.state === "none") return Promise.resolve();
    if (!bank.indexPromise) {
      bank.state = "loading";
      const tryIndex = (i) => getJSON(`${BASES[i]}index.json`).then((ix) => ((BASE = BASES[i]), ix)).catch((e) => (i + 1 < BASES.length && e.status === 404 ? tryIndex(i + 1) : Promise.reject(e)));
      bank.indexPromise = tryIndex(0).then((ix) => {
        D.institutions = ix.institutions || []; D.collections = ix.collections || []; D.courses = ix.courses || [];
        bank.notice = ix.notice || ""; bank.scope = ix.scope || "private"; bank.state = D.courses.length ? "ready" : "none";
      }).catch((e) => { bank.state = e.status === 404 ? "none" : "error"; bank.indexPromise = null; });
    }
    return bank.indexPromise;
  }
  function loadCollections(ids) {
    return Promise.all([...new Set(ids)].filter((id) => id && !bank.loaded.has(id) && coll(id)).map((id) => {
      if (!bank.pending.has(id)) bank.pending.set(id, getJSON(`${BASE}${id}.json`).then((d) => {
        // Defence in depth: only questions with a verified answer can be served.
        d.questions.filter((q) => Number.isInteger(q.answer) && q.source?.verified).forEach((q) => { if (!qmap.has(q.id)) { qmap.set(q.id, q); D.questions.push(q); } });
        bank.loaded.add(id);
      }).finally(() => bank.pending.delete(id)));
      return bank.pending.get(id);
    }));
  }
  /* Render `draw` once the index and the collections named by `needs()` are loaded. */
  function ensure(view, needs, draw) {
    const missing = () => (needs ? needs() : []).filter((id) => !bank.loaded.has(id));
    if ((bank.state === "ready" && !missing().length) || bank.state === "none") return draw();
    view.innerHTML = `<div class="pq-loading" role="status"><span class="pq-skel"></span><span class="pq-skel"></span><span class="pq-skel short"></span><span class="sr-only">Loading past questions…</span></div>`;
    loadIndex().then(() => (bank.state === "ready" ? loadCollections(needs ? needs() : []) : null))
      .then(() => { if (view.isConnected) bank.state === "error" ? ErrorState(view) : draw(); })
      .catch(() => { if (view.isConnected) ErrorState(view); });
  }
  function ErrorState(view) {
    view.innerHTML = ui.empty({ icon: "refresh", title: "Couldn't load past questions", body: "Check your connection and try again.", action: ui.btn("Try again", { icon: "refresh", attrs: "data-retry" }) });
    view.addEventListener("click", (e) => { if (e.target.closest("[data-retry]")) { bank.state = "idle"; R.refresh(); } }, { once: true });
  }

  /* ---------- Lookups ---------- */
  const store = () => { const s = (R.state.pastq = R.state.pastq || {}); s.attempts = s.attempts || []; s.simSeen = s.simSeen || []; return s; };
  const coll = (id) => D.collections.find((c) => c.id === id);
  const course = (id) => D.courses.find((c) => c.id === id);
  const qOf = (id) => qmap.get(id);
  const qsInCourse = (cid) => D.questions.filter((q) => q.course === cid);
  const inst = (id) => D.institutions.find((i) => i.id === id) || { short: "EKSU" };
  const semName = (s) => (s === 1 ? "First semester" : "Second semester");
  const fmtTime = (s) => { s = Math.max(0, Math.floor(s)); const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60); return h ? `${h}:${String(m).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}` : `${m}:${String(s % 60).padStart(2, "0")}`; };
  const md = (t) => (t ? R.md(t) : "");
  const human = (slug) => String(slug || "").replace(/-/g, " ");
  const shuffle = (a) => { const x = [...a]; for (let i = x.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [x[i], x[j]] = [x[j], x[i]]; } return x; };
  const byNumber = (ids) => [...ids].sort((a, b) => (qOf(a).collection === qOf(b).collection ? qOf(a).number - qOf(b).number : qOf(a).collection.localeCompare(qOf(b).collection)));
  /* Source labelling keeps four kinds of content distinct; only "past" exists in the pilot. */
  const SOURCE_KIND = { past: "Historical EKSU exam question", compiled: "Compiled practice (not an EKSU paper)", generated: "Recalro practice question" };
  const sourceLine = (q) => { const c = coll(q.collection); return `${icon("info")}<span>${SOURCE_KIND[q.source?.kind] || "Practice question"} · ${esc(c?.code || "")} ${esc(c?.session || "")}, Q${q.number}. Answer checked and explanation written by Recalro, not EKSU.</span>`; };
  const pilotNotice = () => (bank.notice ? `<details class="pq-notice is-pilot"><summary>${icon("lock")}<span>${bank.scope === "public" ? "<b>Early access</b> · explanations by Recalro · not affiliated with EKSU" : "<b>Private pilot</b> · not for distribution · not affiliated with EKSU"}</span>${icon("chevron-down")}</summary><p>${esc(bank.notice.replace(/^Private development pilot\.\s*/, ""))} Recalro is not affiliated with or endorsed by Ekiti State University.</p></details>` : "");

  /* ---------- Learning record (from this learner's activity log) ---------- */
  // Only entries with a `course` belong to the real bank; older demo entries are ignored.
  const log = () => R.state.activity.filter((a) => a.t === "pastq" && a.course);
  const entriesByQ = () => { const m = new Map(); log().forEach((e) => { if (!m.has(e.qid)) m.set(e.qid, []); m.get(e.qid).push(e); }); return m; };
  /* Mastery of a missed question. An answer counts as independent evidence only if it
     comes at least 10 minutes after the latest mistake, so a correct retry straight
     after reading the explanation never counts. Mastered = independent correct answers
     on two different days, at least one a day or more after the mistake, with no new
     mistake since. The due date gives a simple expanding revision schedule. */
  function mastery(entries) {
    const wrongs = entries.filter((e) => !e.correct);
    if (!wrongs.length) return null;
    const lastWrong = wrongs[wrongs.length - 1], tW = Date.parse(lastWrong.at);
    const after = entries.filter((e) => Date.parse(e.at) > tW);
    const indep = after.filter((e) => e.correct && Date.parse(e.at) - tW >= IMMEDIATE);
    const days = new Set(indep.map((e) => R.dayKey(e.at)));
    const status = days.size >= 2 && indep.some((e) => Date.parse(e.at) - tW >= 0.8 * DAY) ? "mastered" : indep.length ? "improving" : "revise";
    const lastIndep = indep.length ? Date.parse(indep[indep.length - 1].at) : tW;
    const due = status === "revise" ? tW + IMMEDIATE : status === "improving" ? lastIndep + 2 * DAY : lastIndep + 14 * DAY;
    return { status, due, attempts: entries.length, wrongCount: wrongs.length, lastChosen: lastWrong.chosen, lastWrongAt: lastWrong.at, lastAt: entries[entries.length - 1].at, independent: indep.length, quickRetry: after.some((e) => e.correct && Date.parse(e.at) - tW < IMMEDIATE) };
  }
  function mistakes() {
    const out = [];
    entriesByQ().forEach((es, qid) => { const m = mastery(es); if (m) { const last = es[es.length - 1]; out.push({ qid, course: last.course, collection: last.collection, topic: last.topic, concept: last.concept, ...m }); } });
    return out.sort((a, b) => a.due - b.due);
  }
  const STATUS = { revise: { label: "Needs revision", tone: "orange", icon: "refresh" }, improving: { label: "Improving", tone: "teal", icon: "chart" }, mastered: { label: "Mastered", tone: "good", icon: "award" } };
  const statusPill = (s) => `<span class="mk-pill is-${s}">${icon(STATUS[s].icon)}${STATUS[s].label}</span>`;
  const dueMistakes = () => mistakes().filter((m) => m.status !== "mastered" && m.due <= Date.now());

  /* Rewards: XP per question at most once per day, so retries and repeats can't farm it. */
  function rewardFor(qid, correct) {
    const today = R.dayKey(), repeat = log().some((e) => e.qid === qid && R.dayKey(e.at) === today);
    return { xp: repeat ? 0 : correct ? R.content.xp.answerCorrect : R.content.xp.answerWrong, repeat };
  }
  const entry = (q, chosen, mode, reward) => ({ t: "pastq", qid: q.id, collection: q.collection, course: q.course, topic: q.topic, concept: q.concept, correct: chosen === q.answer, chosen, mode, xp: reward.xp, repeat: reward.repeat });

  function performance() {
    const lg = log(), correct = lg.filter((a) => a.correct).length;
    const recent = lg.slice(-30), recentAcc = recent.length ? (recent.filter((a) => a.correct).length / recent.length) * 100 : 0;
    const unique = new Set(lg.map((a) => a.qid)).size, total = R.sum(D.courses, (c) => c.verifiedCount || 0), coverage = total ? Math.min(100, (unique / total) * 100) : 0;
    return { log: lg, attempted: lg.length, correct, incorrect: lg.length - correct, accuracy: lg.length ? (correct / lg.length) * 100 : null, courses: new Set(lg.map((a) => a.course)).size, readiness: lg.length >= 20 ? Math.round(recentAcc * 0.7 + coverage * 0.3) : null, unique, coverage };
  }
  const courseStats = (cid) => {
    const lg = log().filter((a) => a.course === cid), atts = store().attempts.filter((a) => a.course === cid);
    const pct = (a) => (a.total ? (a.score / a.total) * 100 : 0);
    return { seen: new Set(lg.map((a) => a.qid)).size, answered: lg.length, accuracy: lg.length ? (lg.filter((a) => a.correct).length / lg.length) * 100 : null, attempts: atts.length, best: atts.length ? Math.max(...atts.map(pct)) : null, bestExam: atts.some((a) => a.mode === "exam") ? Math.max(...atts.filter((a) => a.mode === "exam").map(pct)) : null };
  };
  /* Weak areas: same thresholds as the dashboard's Weakness Detector (R.weakTopics). */
  function weakTopics() {
    const by = {};
    log().forEach((e) => { const k = `${e.course}|${e.topic}`; const t = (by[k] = by[k] || { course: e.course, topic: e.topic, attempts: 0, errors: 0 }); t.attempts++; if (!e.correct) t.errors++; });
    return Object.values(by).map((t) => ({ ...t, rate: t.errors / t.attempts })).filter((t) => t.attempts >= 2 && t.errors >= 1 && t.rate >= 0.3).sort((a, b) => b.rate - a.rate || b.errors - a.errors);
  }

  /* ---------- Similar-question engine ----------
     Same concept first (any course), then same topic in the same course. Never the
     question itself, a copy of it from another session, anything in the current
     session, or (when avoidable) something recommended recently. Up to three. */
  function similarPool(q, exclude = [], later = []) {
    const skip = new Set([q.id, ...(q.variants || []), ...exclude]), recent = new Set(store().simSeen), answered = new Set(log().map((e) => e.qid)), upcoming = new Set(later);
    // Questions still ahead in the current session are allowed (early practice), but ranked below fresh ones.
    const score = (x) => (x.concept === q.concept ? 4 : 0) + (x.course === q.course ? 1 : 0) + (answered.has(x.id) ? 0 : 1) - (recent.has(x.id) ? 3 : 0) - (upcoming.has(x.id) ? 1 : 0);
    const cands = D.questions.filter((x) => !skip.has(x.id) && (x.concept === q.concept || (x.topic === q.topic && x.course === q.course)));
    const picked = [];
    shuffle(cands).sort((a, b) => score(b) - score(a)).forEach((x) => { if (picked.length < 3 && !picked.some((p) => p.variants?.includes(x.id))) picked.push(x); });
    return { list: picked, sameConcept: picked.length && picked.every((x) => x.concept === q.concept) };
  }
  const rememberSimilar = (ids) => { const s = store(); s.simSeen = [...s.simSeen.filter((x) => !ids.includes(x)), ...ids].slice(-60); };
  const tutorLink = (q, chosen) => {
    const c = coll(q.collection), opts = q.options.map((o, i) => `${KEYS[i]}. ${o}`).join("; ");
    const ask = `I'm practising ${c.code} (${c.title}) with an EKSU past question from ${c.session}.\nQuestion: ${q.q}\nOptions: ${opts}\n${chosen != null && chosen !== q.answer ? `I chose ${KEYS[chosen]} (${q.options[chosen]}), but the correct answer is ${KEYS[q.answer]} (${q.options[q.answer]}).` : `The correct answer is ${KEYS[q.answer]} (${q.options[q.answer]}).`}\nPlease explain the idea behind it in simple terms, and give me one quick example to check I understand.`;
    return `#/app/tutor?new=1&ask=${encodeURIComponent(ask)}`;
  };

  /* ======================= Routing ======================= */
  let run = null;
  const persist = () => { const s = store(); if (run && !run.finished) s.active = { ...run, similar: null }; else delete s.active; R.save({ localOnly: true }); };
  R.page("pastq", {
    title: "Past Questions",
    crumb: (ctx) => ({ course: "Course", run: "CBT", result: "Results", continue: "Continue", mistakes: "My Mistakes", performance: "Performance", papers: "PDF Papers", written: "Written practice" }[ctx.sub[0]] || null),
    leave: () => {
      if (R.currentRoute()?.sub[0] !== "run" || !run || run.finished) return true;
      persist();
      if (run.mode !== "exam") { R.toast("Practice saved. Pick it up any time from Past Questions › Continue.", { icon: "check-circle" }); return true; }
      return R.confirm({ title: "Leave this exam?", body: "Your answers are saved, but the exam timer keeps running while you're away. You can resume from Past Questions › Continue.", confirmLabel: "Leave exam", cancelLabel: "Keep going" });
    },
    render(view, ctx) {
      R.library?.load().catch(() => {}); // so feedback can link to the lesson for a concept
      view.classList.add("view-pastq");
      const [sub, arg] = ctx.sub;
      if (sub === "run") return CBTWorkspace(view);
      if (sub === "setup") { const c = coll(arg); R.go(c ? `pastq/course/${c.course}?session=${encodeURIComponent(c.session)}` : "pastq"); return; }
      if (sub === "course") return ensure(view, () => course(arg)?.collections || [], () => CourseSetup(view, arg, ctx.query));
      if (sub === "result") { const a = store().attempts.find((x) => x.id === arg); return ensure(view, () => a?.collections || [], () => ExaminationResults(view, arg)); }
      if (sub === "papers") { R.go("library" + (Object.keys(ctx.query || {}).length ? "?" + new URLSearchParams(ctx.query).toString() : "")); return; }
      if (sub === "written") return WrittenPaper(view, arg);
      if (sub === "mistakes") return ensure(view, () => [...new Set(mistakes().map((m) => m.collection))], () => Hub(view, "mistakes", ctx.query));
      if (sub === "continue") return ensure(view, () => store().active?.collections || [], () => Hub(view, "continue", ctx.query));
      if (sub === "performance") return ensure(view, null, () => Hub(view, "performance", ctx.query));
      return ensure(view, null, () => Hub(view, "courses", ctx.query));
    },
  });

  /* ======================= Hub ======================= */
  function Hub(view, tab, query) {
    if (bank.state !== "ready") {
      view.innerHTML = `<section class="pq-hero"><div class="pq-hero-copy"><span class="pq-inst"><b>EKSU</b>Past Questions</span><h1>Past Questions</h1><p>No past questions are available right now.</p><p class="pq-notice">${icon("info")}<span>Meanwhile, practise with Recalro's own lessons and practice questions. They are original material, not past examination questions.</span></p><div class="pq-hero-actions">${ui.link("Practise built-in topics", "practice", { icon: "target" })}${ui.link("Go to Learn", "learn", { tone: "soft", icon: "search" })}</div></div></section>`;
      return;
    }
    const due = dueMistakes().length, p = performance();
    const tabs = [
      { id: "courses", label: "Courses", icon: "book", route: "pastq" },
      
      { id: "continue", label: "Continue", icon: "play", route: "pastq/continue", count: store().active ? 1 : null },
      { id: "mistakes", label: "My Mistakes", icon: "target", route: "pastq/mistakes", count: due || null },
      { id: "performance", label: "Performance", icon: "chart", route: "pastq/performance" },
    ];
    view.innerHTML = `
      <header class="pq-hub-head">
        <div><span class="pq-inst"><b>EKSU</b>100 Level</span><h1>Past Questions</h1><p>Practise real exam questions, understand every mistake, and come back stronger.</p></div>
        <div class="pq-hub-ring">${ui.ring(p.readiness ?? 0, { size: 84, stroke: 8, tone: "orange", label: p.readiness == null ? "—" : `${p.readiness}%`, sub: "ready", aria: p.readiness == null ? "Readiness appears after 20 answers" : `Readiness ${p.readiness}%` })}<small>${p.readiness == null ? `Readiness after ${Math.max(0, 20 - p.attempted)} more answers` : "70% recent accuracy · 30% coverage"}</small></div>
      </header>
      ${pilotNotice()}
      <p>${ui.link("Browse past-paper PDFs in Library", "library", { tone:"soft", icon:"archive" })}</p>
      ${ui.tabs(tabs, tab, "Past Questions sections").replace('class="tabs"', 'class="tabs pq-tabs"')}
      <div class="pq-panel"></div>`;
    const panel = R.$(".pq-panel", view);
    ({ courses: CourseLibrary, papers: PdfPaperLibrary, continue: ContinuePanel, mistakes: MistakeNotebook, performance: PerformancePanel })[tab](panel, view, query);
  }

  /* ---------- Original past-paper PDFs ---------- */
  let paperLibraryPromise = null;
  // On localhost the private pilot (withheld papers) is tried first; the public catalogue lists cleared papers only.
  const loadPaperLibrary = () => (PILOT_HOST ? getJSON("/__pilot/pastq/paper-library.json").catch(() => getJSON("/data/pastq/paper-library.json")) : getJSON("/data/pastq/paper-library.json"))
    .catch((err) => { paperLibraryPromise = null; throw err; });
  async function archiveWithCorrections(data){const rows=await R.archiveCorrections?.()||[];const map=new Map(rows.map(r=>[r.id,r]));return {...data,papers:(data.papers||[]).map(p=>({...p,...(map.get(p.id)||{})}))};}
  const paperTranscriptions = new Map();
  const paperDrafts = new Map();
  function openPaperTranscription(paper) {
    const userId = window.RecalroAuth?.currentUser?.()?.id;
    if (!userId) { R.toast("Sign in to use AI transcription.", { icon:"info" }); return; }
    const draftKey = `recalro-paper-draft:${userId}:${paper.id}`;
    if (paperTranscriptions.has(draftKey)) { R.toast("This paper is already being processed.", { icon:"info" }); return; }
    let draft = "";
    try { draft = paperDrafts.get(draftKey) ?? localStorage.getItem(draftKey) ?? ""; } catch { draft = paperDrafts.get(draftKey) || ""; }
    const saveDraft = (text) => { paperDrafts.set(draftKey, text); try { localStorage.setItem(draftKey, text); return true; } catch { return false; } };
    let saving = true;
    R.dialog({
      title:"Review AI transcription",
      size:"lg",
      body:`<div class="pq-paper-review"><p>Generate one paper, then compare and edit the text before saving. Diagrams and unclear text need checking against the original.</p><a href="${esc(paper.file)}" target="_blank" rel="noopener">Open original PDF</a><p><button type="button" class="btn btn-soft" data-paper-generate>${draft ? "Generate again" : "Generate transcription"}</button></p><p data-paper-status role="status"></p><label for="paper-draft-${esc(paper.id)}">Transcription</label><textarea id="paper-draft-${esc(paper.id)}" data-paper-draft rows="16" placeholder="Your transcription will appear here."></textarea></div>`,
      actions:[{ label:"Close" }, { label:"Download PDF", tone:"primary", onClick:async (dialog) => {
        const text = dialog.querySelector('[data-paper-draft]').value.trim();
        if (!text) { R.toast("Generate or enter a transcription first.", { icon:"info" }); return true; }
        const button = dialog.querySelector('.r-dialog-actions .btn-primary');
        if (button?.disabled) return true;
        if (button) { button.disabled = true; button.textContent = 'Preparing…'; }
        try { await R.downloadExamPdf({ title:[paper.code,paper.title,paper.session,paper.semester===1?"First semester":paper.semester===2?"Second semester":""].filter(Boolean).join(" — "), text }); R.toast('Your PDF has been downloaded.'); }
        catch (error) { R.toast(error.message || 'The PDF could not be prepared. Please try again.', { icon:'info' }); }
        finally { if (button) { button.disabled = false; button.textContent = 'Download PDF'; } }
        return true;
      } }],
      onOpen:(dialog) => {
        const textarea = dialog.querySelector('[data-paper-draft]');
        const button = dialog.querySelector('[data-paper-generate]');
        const status = dialog.querySelector('[data-paper-status]');
        textarea.value = draft;
        status.textContent = draft ? "Draft saved in this browser. Review it against the original." : "One request processes this paper. Review the result before saving.";
        textarea.addEventListener('input', () => { saving = saveDraft(textarea.value); status.textContent = saving ? "Draft saved in this browser." : "Could not save the draft in this browser. Keep this window open while you review."; });
        button.addEventListener('click', async () => {
          if (paperTranscriptions.has(draftKey)) { status.textContent = "This paper is already being processed."; return; }
          if (textarea.value.trim() && !await R.confirm({ title:"Generate again?", body:"This uses another AI request and replaces the current draft if it succeeds.", confirmLabel:"Generate again" })) return;
          const previousText = textarea.value;
          button.disabled = true; textarea.readOnly = true; status.textContent = "Reading the paper…";
          const request = (async () => {
            await window.RecalroAuth?.ready;
            const token = window.RecalroAuth?.accessToken?.();
            if (!token) throw new Error("Sign in to use AI transcription.");
            const response = await fetch('/api/gemini-paper', { method:'POST', headers:{ 'Content-Type':'application/json', Authorization:`Bearer ${token}` }, body:JSON.stringify({ paperId:paper.id }) });
            const data = await response.json();
            if (!response.ok) throw new Error(data.error || 'The paper could not be transcribed.');
            return data.text;
          })();
          paperTranscriptions.set(draftKey, request);
          try {
            const text = await request;
            if ((paperDrafts.get(draftKey) ?? previousText) !== previousText || textarea.value !== previousText) {
              status.textContent = "Your edits were kept. Generate again if you want to replace them.";
            } else {
              textarea.value = text; saving = saveDraft(text);
              status.textContent = saving ? "Draft saved in this browser. Compare it with the original and edit it before saving." : "Transcription ready. Browser storage is unavailable, so keep this window open while you review.";
            }
            button.textContent = "Generate again";
          } catch (error) { status.textContent = error.message || "The paper could not be transcribed."; }
          finally { paperTranscriptions.delete(draftKey); button.disabled = false; textarea.readOnly = false; }
        });
      }
    });
  }
  R.page("library", { title:"Library", render(view, ctx) {
    view.classList.add("view-pastq");
    view.innerHTML = `${ui.header({ eyebrow:"Resources", title:"Library", desc:"Find past examination papers and your own study materials by course, year and semester.", actions:ui.link("My subjects", "subjects", { icon:"book", tone:"soft" }) })}<div class="pq-panel"></div>`;
    const panel = R.$(".pq-panel", view);
    const tabs = [{id:"papers",label:"Past questions",route:"library",icon:"file"},{id:"mine",label:"My uploads",route:"library/mine",icon:"archive"},{id:"shared",label:"Shared Library",route:"library/shared",icon:"book"}];
    if(ctx.sub[0]==="review"){location.replace("/admin.html#library");return;}
    const tab=["mine","shared"].includes(ctx.sub[0])?ctx.sub[0]:"papers";
    panel.insertAdjacentHTML("beforebegin",ui.tabs(tabs,tab,"Library sections"));
    if(tab==="mine")PersonalLibrary(panel,ctx.query);else if(tab==="shared")SharedLibrary(panel,false);else PdfPaperLibrary(panel,view,ctx.query);
  } });

  function PersonalLibrary(panel,query={}) {
    panel.innerHTML = '<section class="pq-docs"><div class="pq-docs-head"><h2>My uploads</h2><p>Private PDFs available across devices. Share only material you have permission to distribute.</p><p data-personal-stats></p><a class="btn btn-primary btn-sm" href="#/app/subjects">Upload study material</a></div><label class="pq-doc-search"><span class="sr-only">Search uploads</span><input type="search" placeholder="Search course, title, filename, year or text"></label><ul class="pq-doc-list"></ul></section>';
    const input=panel.querySelector("input"), list=panel.querySelector("ul"), stats=panel.querySelector("[data-personal-stats]");
    let shares=[];
    input.value=query.q||"";
    const draw=()=>{
      const q=input.value.trim().toLowerCase(), documents=R.state.materials.filter(f=>f.branded);
      const cloud=documents.filter(f=>f.storage==="cloud"), source=cloud.reduce((sum,f)=>sum+(f.size||0),0), stored=cloud.reduce((sum,f)=>sum+(f.pdfSize||0),0);
      stats.textContent=cloud.length+" cloud PDFs · "+(stored/1048576).toFixed(2)+" MiB stored · "+(source>stored?((source-stored)/1048576).toFixed(2)+" MiB smaller than sources":"original layout retained");
      const rows=documents.filter(f=>[f.name,f.courseCode,f.courseTitle,R.subject(f.subject)?.name,f.session,f.text].filter(Boolean).join(" ").toLowerCase().includes(q));
      list.innerHTML=rows.map(f=>{
        const share=shares.find(s=>s.document_id===f.id);
        return `<li class="pq-doc-row"><div class="pq-doc-main"><span class="pq-code">${esc(f.courseCode||"Personal material")}</span><h3>${esc(f.name)}</h3><p>${esc([f.courseTitle,f.level&&f.level+" Level",f.semester===1?"First semester":f.semester===2?"Second semester":"",f.session,f.storage==="cloud"?"Private cloud":"Legacy device storage",share&&"Sharing: "+share.status].filter(Boolean).join(" · "))}</p></div><div class="pq-doc-actions"><button type="button" class="btn btn-primary btn-sm" data-personal-download="${esc(f.id)}">Download PDF</button>${f.storage==="cloud"?`<button type="button" class="btn btn-soft btn-sm" data-personal-share="${esc(f.id)}">${share?"Withdraw submission":"Submit for sharing"}</button>`:""}</div></li>`;
      }).join("")||'<li class="pq-doc-empty">No matching uploads. Add materials from My Subjects.</li>';
    };
    input.addEventListener("input",draw);
    list.addEventListener("click",async e=>{
      const b=e.target.closest("[data-personal-download],[data-personal-share]");if(!b||b.disabled)return;
      const f=R.state.materials.find(x=>x.id===(b.dataset.personalDownload||b.dataset.personalShare));if(!f)return;b.disabled=true;
      try{
        if(b.dataset.personalDownload)await R.downloadMaterialPdf(f);
        else{const share=shares.find(s=>s.document_id===f.id);const changed=share?await R.withdrawLibraryShare(f.id):await R.submitLibraryShare(f);if(changed){shares=await R.libraryShares({mine:true});draw();}}
      }catch(error){R.toast(error.message||"Library action failed",{icon:"info"});}finally{b.disabled=false;}
    });
    draw();
    Promise.all([R.refreshCloudMaterials(),R.libraryShares({mine:true})]).then(([,data])=>{shares=data;if(panel.isConnected)draw();}).catch(error=>{if(panel.isConnected)R.toast(error.message||"Could not sync Library",{icon:"info"});});
  }
  async function SharedLibrary(panel,review=false){
    panel.innerHTML='<section class="pq-docs"><div class="pq-docs-head"><h2></h2><p data-shared-stats></p></div><label class="pq-doc-search"><span class="sr-only">Search shared materials</span><input type="search" placeholder="Search course, title, session or semester"></label><label data-saved-only><input type="checkbox"> Saved documents only</label><ul class="pq-doc-list"><li>Loading…</li></ul></section>';
    const title=panel.querySelector("h2"),stats=panel.querySelector("[data-shared-stats]"),input=panel.querySelector("input[type=search]"),saved=panel.querySelector("[data-saved-only] input"),list=panel.querySelector("ul");
    title.textContent=review?"Library moderation":"Shared Library";
    if(review)saved.parentElement.hidden=true;
    let rows=[],bookmarks=new Set();
    function draw(){
      const term=input.value.trim().toLowerCase();
      list.innerHTML=rows.filter(s=>(!saved.checked||bookmarks.has(s.document_id))&&[s.title,s.course_code,s.course_title,s.academic_session,s.semester===1?"first semester":s.semester===2?"second semester":""].filter(Boolean).join(" ").toLowerCase().includes(term)).map(s=>`<li class="pq-doc-row"><div class="pq-doc-main"><span class="pq-code">${esc(s.course_code||"Study material")}</span><h3>${esc(s.title)}</h3><p>${esc([s.course_title,s.level&&s.level+" Level",s.academic_session,s.semester===1?"First semester":s.semester===2?"Second semester":"Semester not recorded"].filter(Boolean).join(" · "))}</p></div><div class="pq-doc-actions"><button type="button" class="btn btn-primary btn-sm" data-shared-action="download" data-shared-id="${esc(s.document_id)}">Download PDF</button>${review?`<button class="btn btn-soft btn-sm" data-shared-action="approved" data-shared-id="${esc(s.document_id)}">Approve</button><button class="btn btn-ghost btn-sm" data-shared-action="rejected" data-shared-id="${esc(s.document_id)}">Reject</button>`:`<button class="btn btn-soft btn-sm" data-shared-action="bookmark" data-shared-id="${esc(s.document_id)}">${bookmarks.has(s.document_id)?"Remove saved":"Save reference"}</button><button class="btn btn-ghost btn-sm" data-shared-action="report" data-shared-id="${esc(s.document_id)}">Report</button>`}</div></li>`).join("")||'<li class="pq-doc-empty">No matching resources.</li>';
    }
    input.addEventListener("input",draw);saved.addEventListener("change",draw);
    list.addEventListener("click",async e=>{
      const b=e.target.closest("[data-shared-action]");if(!b||b.disabled)return;const s=rows.find(x=>x.document_id===b.dataset.sharedId);if(!s)return;b.disabled=true;
      try{
        if(b.dataset.sharedAction==="download")await R.downloadSharedPdf(s);
        else if(b.dataset.sharedAction==="report"){R.reportLibraryResource(s);}
        else if(b.dataset.sharedAction==="bookmark"){const yes=await R.toggleLibraryBookmark(s.document_id,bookmarks.has(s.document_id));if(yes)bookmarks.add(s.document_id);else bookmarks.delete(s.document_id);draw();}
        else if(await R.reviewLibraryShare(s.document_id,b.dataset.sharedAction)){rows=await R.libraryShares({review:true});draw();}
      }catch(error){R.toast(error.message||"Action failed",{icon:"info"});}finally{b.disabled=false;}
    });
    try{
      const session=await R.librarySession();
      if(review&&!session.moderator)throw new Error("Library moderator access is required.");
      rows=await R.libraryShares({review});
      if(review){
        const m=await R.libraryStorageStats(), mb=n=>(Number(n||0)/1048576).toFixed(2)+" MiB";
        stats.textContent="Stored: "+mb(m.actual_object_bytes)+" · "+m.documents+" ready · "+m.pending+" pending · "+m.approved+" approved · "+m.orphan_objects+" orphan objects · "+m.unique_hashes+" unique hashes · sources "+mb(m.source_bytes)+" / branded "+mb(m.pdf_bytes);
      }else{bookmarks=new Set(await R.libraryBookmarks());stats.textContent="Approved community resources. Saving a reference does not create a new PDF copy.";}
      if(panel.isConnected)draw();
    }catch(error){if(panel.isConnected)list.textContent=error.message||"Could not load Library.";}
  }
  function PdfPaperLibrary(panel, view, query = {}) {
    panel.innerHTML = `<section class="pq-docs"><div class="pq-docs-head"><span class="pq-eyebrow">COURSE ARCHIVE</span><h2>Past-paper PDFs</h2><p>Browse scanned papers by course, title or session. Preview online or download a copy.</p></div><label class="pq-doc-search"><span class="sr-only">Search past papers</span><input type="search" value="${esc(query.q || "")}" placeholder="Search course, title or year" autocomplete="off"></label><div class="toolbar pq-paper-filters"><label>Academic session / year <select data-paper-session data-native><option value="">All years</option></select></label><label>Semester <select data-paper-semester data-native><option value="">All semesters</option><option value="1">First semester</option><option value="2">Second semester</option><option value="unknown">Not recorded</option></select></label><label>Level <select data-paper-level data-native><option value="">All levels</option></select></label></div><p class="pq-doc-count" role="status"></p><ul class="pq-doc-list"></ul></section>`;
    const list = R.$(".pq-doc-list", panel), count = R.$(".pq-doc-count", panel), input = R.$(".pq-doc-search input", panel);
    const session = panel.querySelector("[data-paper-session]"), semester = panel.querySelector("[data-paper-semester]"), level = panel.querySelector("[data-paper-level]");
    const draw = (papers) => {
      const term = input.value.trim().toLowerCase();
      const rows = papers.filter(p => `${p.code} ${p.title} ${p.session || ""} ${p.level || ""} ${p.semester === 1 ? "first semester" : p.semester === 2 ? "second semester" : ""}`.toLowerCase().includes(term) && (!session.value || (p.session || "unknown") === session.value) && (!semester.value || String(p.semester || "unknown") === semester.value) && (!level.value || String(p.level || "unknown") === level.value));
      count.textContent = `${rows.length} ${rows.length === 1 ? "paper" : "papers"} · ${papers.length} PDFs across ${new Set(papers.map((p) => p.code)).size} course codes`;
      list.innerHTML = rows.length ? rows.map((p) => {
        const facts = [p.level ? `${p.level} Level` : "Level not listed", p.semester ? `${p.semester === 1 ? "First" : "Second"} semester` : "Semester not listed", p.session || "Session not listed", p.pages ? `${p.pages} pages` : ""].filter(Boolean).join(" · ");
        return `<li class="pq-doc-row"><div class="pq-doc-main"><span class="pq-code">${esc(p.code)}</span><h3>${esc(p.title)}</h3><p>${esc(facts)}</p>${p.copies > 1 ? `<small>${p.copies} identical source copies grouped</small>` : ""}</div><div class="pq-doc-actions"><a class="btn btn-primary btn-sm" href="#/app/pastq/written/${p.id}">Practise</a><button type="button" class="btn btn-soft btn-sm" data-paper-preview="${esc(p.id)}">Preview PDF</button><button type="button" class="btn btn-ghost btn-sm" data-paper-download="${esc(p.id)}">Download</button><button type="button" class="btn btn-soft btn-sm" data-paper-perfect="${esc(p.id)}">Transcribe with AI</button></div></li>`;
      }).join("") : `<li class="pq-doc-empty">No papers match “${esc(term)}”. Try a course code such as CHM 409.</li>`;
    };
    input.addEventListener("input", () => {
      const papers = panel._pqPapers;
      if (papers) draw(papers);
    });
    [session, semester, level].forEach(select => select.addEventListener("change", () => { if (panel._pqPapers) draw(panel._pqPapers); }));
    list.addEventListener("click", async (event) => {
      const preview = event.target.closest("[data-paper-preview]");
      if (preview) {
        const paper = panel._pqPapers?.find(item => item.id === preview.dataset.paperPreview);
        if (!paper || preview.disabled) return;
        preview.disabled = true;
        try { await R.previewBrandedPaper(paper); } catch (error) { R.toast(error.message || "Could not preview PDF.", { icon:"info" }); } finally { preview.disabled = false; }
        return;
      }
      const download = event.target.closest('[data-paper-download]');
      if (download) {
        const paper = panel._pqPapers?.find(item => item.id === download.dataset.paperDownload);
        if (!paper || download.disabled) return;
        download.disabled = true; download.textContent = 'Preparing…';
        try { await R.downloadBrandedPaper(paper); R.toast('Your branded paper is ready.'); }
        catch (error) { R.toast(error.message || 'Could not prepare this PDF. Try again or use the branded preview.', { icon:'info' }); }
        finally { download.disabled = false; download.textContent = 'Download'; }
        return;
      }
      const button = event.target.closest('[data-paper-perfect]');
      const paper = panel._pqPapers?.find(item => item.id === button?.dataset.paperPerfect);
      if (paper) openPaperTranscription(paper);
    });
    if (!paperLibraryPromise) paperLibraryPromise = loadPaperLibrary();
    paperLibraryPromise.then(archiveWithCorrections).then((data) => {
      if (!panel.isConnected) return;
      panel._pqPapers = data.papers || [];
      if (!panel._pqPapers.length) {
        // Nothing to search or filter yet (CSS display rules override the hidden attribute here).
        for (const el of [input.closest("label"), R.$(".pq-paper-filters", panel)]) if (el) el.style.display = "none";
        count.textContent = "";
        list.innerHTML = `<li class="pq-doc-empty">No past-paper PDFs are available right now. Meanwhile, practise with the built-in lessons.</li>`;
        list.insertAdjacentHTML("afterend", `<p>${ui.link("Go to Learn", "learn", { icon: "search" })}</p>`);
        return;
      }
      const populate = (select, values) => values.forEach(value => { const option = document.createElement("option"); option.value = value; option.textContent = value === "unknown" ? "Not recorded" : value; select.append(option); });
      populate(session, [...new Set(panel._pqPapers.map(p => p.session || "unknown"))].sort((a,b) => a === "unknown" ? 1 : b === "unknown" ? -1 : b.localeCompare(a)));
      populate(level, [...new Set(panel._pqPapers.map(p => String(p.level || "unknown")))].sort());
      if ([...session.options].some(o => o.value === query.session)) session.value = query.session;
      if ([...semester.options].some(o => o.value === query.semester)) semester.value = query.semester;
      if ([...level.options].some(o => o.value === query.level)) level.value = query.level;
      draw(panel._pqPapers);
    }).catch(() => {
      if (panel.isConnected) { count.textContent = ""; list.innerHTML = `<li class="pq-doc-empty">The PDF library could not load. Check your connection and try again.</li>`; }
    });
  }

  /* ---------- Written paper practice ---------- */
  function WrittenPaper(view, id) {
    const render = (papers) => {
      const p = papers.find((x) => x.id === id);
      if (!p) { view.innerHTML = ui.empty({ icon: "file", title: "Paper not found", body: "This paper is not in the PDF library.", action: ui.link("Browse PDF papers", "library") }); return; }
      const owner=window.RecalroAuth?.currentUser()?.id;if(!owner){view.textContent="Sign in to save written practice.";return;}
      const key = `recalro_written_paper_${owner}_${p.id}`;
      let saved = {};
      try { saved = JSON.parse(localStorage.getItem(key) || "{}"); } catch { saved = {}; }
      const answers = Array.isArray(saved.answers) && saved.answers.length ? saved.answers : [{ question: 1, response: "" }];
      const answerRows = () => answers.map((a, i) => `<section class="pq-written-answer-row"><label>Question <input type="number" min="1" max="999" value="${esc(a.question || i + 1)}" data-answer-number aria-label="Question number"></label><textarea rows="5" data-answer-text aria-label="Answer for question ${esc(a.question || i + 1)}" placeholder="Write your answer here">${esc(a.response || "")}</textarea><button type="button" class="link-btn" data-remove-answer ${answers.length < 2 ? "hidden" : ""}>Remove answer</button></section>`).join("");
      view.innerHTML = `
        <a class="pq-back" href="#/app/library">${icon("arrow-left")}Back to PDF Papers</a>
        <header class="pq-written-head"><div><span class="pq-code">${esc(p.code)}</span><h1>${esc(p.title)}</h1><p>${esc([p.session, p.level ? `${p.level} Level` : "", p.pages ? `${p.pages} pages` : ""].filter(Boolean).join(" · "))}</p></div><button type="button" class="btn btn-soft" data-written-preview>Open branded PDF separately</button></header>
        <div class="pq-written-note">${icon("info")}<p>This is a written paper. Read each question in the PDF, enter your response on the answer sheet, then review your work against your course materials. Recalro does not auto-mark these answers.</p></div>
        <div class="pq-written-layout"><section class="pq-written-source" aria-label="Past paper PDF"><p data-written-pdf-status role="status">Preparing branded PDF…</p><iframe src="about:blank" title="${esc(p.code)} past paper PDF" hidden></iframe></section>
          <form class="pq-written-answer" data-written-form><h2>Your answer sheet</h2><p>Add a response for each question you attempt. You can save and return to your answers on this device.</p><div class="pq-written-answers">${answerRows()}</div><button type="button" class="btn btn-soft" data-add-answer>${icon("plus")}Add question response</button><div class="pq-written-actions"><span class="pq-written-state" role="status">${saved.completedAt ? `Completed ${esc(new Date(saved.completedAt).toLocaleDateString())}` : saved.updatedAt ? "Draft saved on this device" : "Draft saves on this device"}</span><button type="submit" class="btn btn-primary">${saved.completedAt ? "Update answer sheet" : "Mark practice complete"}</button></div><small>Your responses stay in this browser and are not included in the automatic score.</small></form></div>`;
      const frame=view.querySelector(".pq-written-source iframe"), pdfStatus=view.querySelector("[data-written-pdf-status]");
      view.querySelector("[data-written-preview]").onclick=()=>R.previewBrandedPaper(p).catch(e=>R.toast(e.message,{icon:"info"}));
      R.brandedPaperBlob(p).then(blob=>{if(!frame.isConnected)return;const url=URL.createObjectURL(blob);frame.src=url;frame.hidden=false;pdfStatus.hidden=true;const observer=new MutationObserver(()=>{if(!frame.isConnected){URL.revokeObjectURL(url);observer.disconnect();}});observer.observe(document.body,{childList:true,subtree:true});}).catch(()=>{if(pdfStatus.isConnected)pdfStatus.textContent="Preview unavailable. Try opening the branded PDF separately.";});
      const form = R.$("[data-written-form]", view), rows = R.$(".pq-written-answers", form), state = R.$(".pq-written-state", form);
      let saveTimer;
      const saveDraft = () => {
        state.textContent = "Saving draft…";
        clearTimeout(saveTimer);
        saveTimer = setTimeout(() => {
          saved = { ...saved, answers: R.$$(".pq-written-answer-row", rows).map((row) => ({ question: R.$("[data-answer-number]", row).value, response: R.$("[data-answer-text]", row).value })), updatedAt: new Date().toISOString() };
          delete saved.completedAt;
          try { localStorage.setItem(key, JSON.stringify(saved)); state.textContent = "Draft saved on this device"; }
          catch { state.textContent = "Could not save draft on this device"; }
        }, 300);
      };
      rows.addEventListener("input", saveDraft);
      rows.addEventListener("click", (event) => {
        if (!event.target.closest("[data-remove-answer]")) return;
        const row = event.target.closest(".pq-written-answer-row");
        if (R.$$(".pq-written-answer-row", rows).length < 2) return;
        row.remove();
        R.$$("[data-remove-answer]", rows).forEach((button) => { button.hidden = R.$$(".pq-written-answer-row", rows).length < 2; });
        saveDraft();
      });
      form.addEventListener("click", (event) => {
        if (!event.target.closest("[data-add-answer]")) return;
        const n = R.$$(".pq-written-answer-row", rows).length + 1;
        answers.push({ question: n, response: "" });
        rows.insertAdjacentHTML("beforeend", `<section class="pq-written-answer-row"><label>Question <input type="number" min="1" max="999" value="${n}" data-answer-number aria-label="Question number"></label><textarea rows="5" data-answer-text aria-label="Answer for question ${n}" placeholder="Write your answer here"></textarea><button type="button" class="link-btn" data-remove-answer>Remove answer</button></section>`);
        R.$$('[data-remove-answer]', rows).forEach((button) => { button.hidden = false; });
        saveDraft();
        R.$("[data-answer-text]", rows.lastElementChild)?.focus();
      });
      form.addEventListener("submit", (event) => {
        event.preventDefault();
        clearTimeout(saveTimer);
        saved = { ...saved, answers: R.$$(".pq-written-answer-row", rows).map((row) => ({ question: R.$("[data-answer-number]", row).value, response: R.$("[data-answer-text]", row).value })), updatedAt: new Date().toISOString(), completedAt: new Date().toISOString() };
        if (!saved.answers.some((a) => a.response.trim())) { delete saved.completedAt; state.textContent = "Write at least one response before completing this paper"; return; }
        try { localStorage.setItem(key, JSON.stringify(saved)); state.textContent = `Completed ${new Date(saved.completedAt).toLocaleDateString()}`; R.toast("Written practice saved on this device.", { icon: "check-circle" }); }
        catch { state.textContent = "Could not save this answer sheet on your device"; }
      });
    };
    if (!paperLibraryPromise) paperLibraryPromise = loadPaperLibrary();
    paperLibraryPromise.then(archiveWithCorrections).then((data) => { if (view.isConnected) render(data.papers || []); }).catch(() => {
      if (view.isConnected) view.innerHTML = ui.empty({ icon: "refresh", title: "Couldn't load this paper", body: "Check your connection and try again.", action: ui.link("Browse PDF papers", "library") });
    });
  }

  /* ---------- Courses ---------- */
  const filters = { q: "", level: "", semester: "", session: "", department: "" };
  const FACETS = [
    { key: "level", label: "Level", values: () => [...new Set(D.courses.map((c) => String(c.level)))], show: (v) => `${v} Level`, has: (c, v) => String(c.level) === v },
    { key: "semester", label: "Semester", values: () => [...new Set(D.courses.map((c) => String(c.semester)))], show: (v) => semName(Number(v)), has: (c, v) => String(c.semester) === v },
    { key: "session", label: "Exam session", values: () => [...new Set(D.courses.flatMap((c) => c.sessions))].sort().reverse(), show: (v) => v, has: (c, v) => c.sessions.includes(v) },
    { key: "department", label: "Offered by", values: () => [...new Set(D.courses.map((c) => c.department))], show: (v) => v, has: (c, v) => c.department === v },
  ];
  function matching() {
    const q = filters.q.trim().toLowerCase().replace(/\s+/g, " ");
    return D.courses.filter((c) => (!q || `${c.code} ${c.code.replace(/\s/g, "")} ${c.title}`.toLowerCase().includes(q)) && FACETS.every((f) => !filters[f.key] || f.has(c, filters[f.key])));
  }
  function CourseLibrary(panel, view) {
    const due = dueMistakes().length;
    panel.innerHTML = `
      ${store().active ? `<a class="pq-resume" href="#/app/pastq/continue">${icon("play")}<span><b>Resume your ${store().active.mode === "exam" ? "exam" : "practice"}</b><small>${esc(store().active.label || "")}</small></span>${icon("chevron-right")}</a>` : ""}
      ${due ? `<a class="pq-resume is-due" href="#/app/pastq/mistakes">${icon("target")}<span><b>${R.plural(due, "mistake")} ready for revision</b><small>A short round now helps them stick</small></span>${icon("chevron-right")}</a>` : ""}
      <section class="pq-library" id="pqLibrary" aria-labelledby="pqLibTitle">
        <div class="pq-lib-head"><h2 id="pqLibTitle">Browse courses</h2><span class="pq-count" aria-live="polite"></span></div>
        <div class="pq-search-row">
          <label class="pq-search">${icon("search")}<span class="sr-only">Search by course code or title</span><input type="search" placeholder="Course code or title, e.g. GST 118" value="${esc(filters.q)}" data-pq-search autocomplete="off" enterkeyhint="search"></label>
          <button type="button" class="btn btn-soft pq-filter-btn" data-filters aria-haspopup="dialog">${icon("filter")}<span>Filters</span><i class="pq-fcount" hidden></i></button>
        </div>
        <div class="pq-active" aria-label="Active filters"></div>
        <div class="pq-grid"></div>
      </section>`;
    drawLibrary(panel);
    panel.addEventListener("input", (e) => { if (e.target.matches("[data-pq-search]")) { filters.q = e.target.value; drawLibrary(panel); } });
    panel.addEventListener("click", (e) => {
      if (e.target.closest("[data-filters]")) openFilters(panel);
      const rm = e.target.closest("[data-unfilter]"); if (rm) { filters[rm.dataset.unfilter] = ""; drawLibrary(panel); }
      if (e.target.closest("[data-clear-filters]")) { Object.keys(filters).forEach((k) => (filters[k] = "")); R.$("[data-pq-search]", panel).value = ""; drawLibrary(panel); }
    });
  }
  function drawLibrary(panel) {
    const list = matching(), active = FACETS.filter((f) => filters[f.key]);
    R.$(".pq-count", panel).textContent = `${list.length} of ${R.plural(D.courses.length, "course")}`;
    const badge = R.$(".pq-fcount", panel); badge.hidden = !active.length; badge.textContent = active.length;
    R.$(".pq-active", panel).innerHTML = active.length ? `${active.map((f) => `<button type="button" class="pq-chip" data-unfilter="${f.key}" aria-label="Remove filter ${esc(f.show(filters[f.key]))}">${esc(f.show(filters[f.key]))}${icon("x")}</button>`).join("")}<button type="button" class="link-btn" data-clear-filters>Clear all</button>` : "";
    R.$(".pq-grid", panel).innerHTML = list.length ? list.map(CourseCard).join("")
      : ui.empty({ icon: "search", title: "No courses match", body: "Try another course code, or clear your filters.", action: ui.btn("Clear filters", { tone: "soft", attrs: "data-clear-filters" }) });
  }
  function CourseCard(c) {
    const s = courseStats(c.id), seenPct = c.verifiedCount ? (s.seen / c.verifiedCount) * 100 : 0, topics = new Set(D.collections.filter((x) => x.course === c.id).flatMap((x) => Object.keys(x.topics || {}))).size;
    return `<article class="pq-card">
      <div class="pq-card-top"><span class="pq-code">${esc(c.code)}</span><span class="pq-src is-verified">${icon("check-circle")}Past papers</span></div>
      <h3>${esc(c.title)}</h3>
      <p class="pq-meta">${c.level} Level · ${semName(c.semester)} · ${esc(c.department)}</p>
      <ul class="pq-sessions" aria-label="Exam sessions">${c.sessions.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>
      <ul class="pq-facts"><li>${icon("check-circle")}${c.verifiedCount} verified questions</li><li>${icon("grid")}${R.plural(topics, "topic")}</li></ul>
      <div class="pq-status"><span class="pq-mini-bar"><i style="width:${seenPct}%"></i></span><small>${s.seen ? `${s.seen}/${c.verifiedCount} practised${s.best != null ? ` · best ${Math.round(s.best)}%` : ""}` : "Not started"}</small></div>
      <a class="btn btn-primary btn-block" href="#/app/pastq/course/${c.id}">${icon("play")}<span>${s.seen ? "Continue practising" : "Start practising"}</span></a>
    </article>`;
  }
  /* CourseFilters: a bottom sheet on phones, a side panel on desktop. */
  function openFilters(panel) {
    const draft = { ...filters };
    const body = `<form class="pq-filters">${FACETS.map((f) => `<fieldset><legend>${f.label}</legend><div class="pq-fopts">
        ${[["", "Any"], ...f.values().map((v) => [v, f.show(v)])].map(([v, l]) => `<label class="pq-fopt"><input type="radio" name="${f.key}" value="${esc(v)}" ${draft[f.key] === v ? "checked" : ""}><span>${esc(l)}</span></label>`).join("")}
      </div></fieldset>`).join("")}
      <div class="pq-fbar"><button type="button" class="btn btn-ghost" data-freset>Reset</button><button type="submit" class="btn btn-primary">Show <b data-fn></b> courses</button></div></form>`;
    R.sheet({ title: "Filter courses", body, cls: "pq-filter-sheet", onOpen(d, close) {
      const form = d.querySelector("form");
      const count = () => { const saved = { ...filters }; Object.assign(filters, draft); d.querySelector("[data-fn]").textContent = matching().length; Object.assign(filters, saved); };
      form.addEventListener("change", (e) => { draft[e.target.name] = e.target.value; count(); });
      d.querySelector("[data-freset]").addEventListener("click", () => { FACETS.forEach((f) => (draft[f.key] = "")); form.querySelectorAll('input[value=""]').forEach((i) => (i.checked = true)); count(); });
      form.addEventListener("submit", (e) => { e.preventDefault(); Object.assign(filters, draft); close(); drawLibrary(panel); });
      count();
    }, onClose: () => R.$("[data-filters]", panel)?.focus() });
  }

  /* ---------- Continue ---------- */
  function ContinuePanel(panel) {
    const a = store().active, recent = [...store().attempts].reverse().filter((x) => course(x.course)).slice(0, 6);
    const inProgress = D.courses.map((c) => ({ c, s: courseStats(c.id) })).filter(({ c, s }) => s.seen && s.seen < c.verifiedCount);
    const due = dueMistakes();
    const activeHTML = a ? (() => {
      const answered = a.mode === "exam" ? Object.keys(a.answers).length : Object.keys(a.checked).length;
      const left = a.limit ? a.limit - (Date.now() - a.startedAt) / 1000 : null;
      return `<article class="pq-active-run"><span class="pq-ar-ic">${icon(a.mode === "exam" ? "clock" : "bulb")}</span><div><b>${a.mode === "exam" ? "Exam in progress" : "Practice in progress"}</b><p>${esc(a.label)} · ${answered} of ${a.qids.length} answered${left != null ? ` · ${left > 0 ? `${fmtTime(left)} left` : "time is up"}` : ""}</p><small>Started ${R.relTime(new Date(a.startedAt).toISOString())}</small></div>
        <div class="pq-ar-actions"><button type="button" class="btn btn-primary" data-resume-run>${icon("play")}<span>${left != null && left <= 0 ? "Submit and see results" : "Resume"}</span></button><button type="button" class="btn btn-ghost" data-discard-run>Discard</button></div></article>`;
    })() : "";
    panel.innerHTML = `
      ${activeHTML}
      ${due.length ? `<article class="pq-cta">${icon("target")}<div><b>${R.plural(due.length, "mistake")} due for revision</b><small>Spaced revision: they come back when you're most likely to forget.</small></div><button type="button" class="btn btn-primary" data-revise-due>Revise now</button></article>` : ""}
      ${inProgress.length ? `<h2 class="pq-h2">Courses in progress</h2><ul class="pq-prog">${inProgress.map(({ c, s }) => `<li><a href="#/app/pastq/course/${c.id}"><span class="pq-code">${esc(c.code)}</span><span><b>${esc(c.title)}</b><small>${s.seen}/${c.verifiedCount} practised${s.accuracy != null ? ` · ${Math.round(s.accuracy)}% accuracy` : ""}</small></span><span class="pq-mini-bar"><i style="width:${(s.seen / c.verifiedCount) * 100}%"></i></span>${icon("chevron-right")}</a></li>`).join("")}</ul>` : ""}
      ${recent.length ? `<h2 class="pq-h2">Recent sessions</h2><ul class="pq-recent-list">${recent.map(AttemptRow).join("")}</ul>` : ""}
      ${!a && !due.length && !inProgress.length && !recent.length ? ui.empty({ icon: "play", title: "Nothing to continue yet", body: "Start a course and your unfinished sessions, mistakes due for revision and recent results will appear here.", action: ui.link("Browse courses", "pastq", { icon: "book" }) }) : ""}`;
    panel.addEventListener("click", async (e) => {
      if (e.target.closest("[data-resume-run]")) resumeRun();
      if (e.target.closest("[data-discard-run]") && (await R.confirm({ title: "Discard this session?", body: "Answers in this unfinished session won't be saved to your results.", confirmLabel: "Discard", tone: "danger", cancelLabel: "Keep it" }))) { delete store().active; run = null; R.save({ localOnly: true }); R.refresh(); }
      if (e.target.closest("[data-revise-due]")) startMistakeRun(due.map((m) => m.qid));
    });
  }
  const AttemptRow = (a) => { const c = course(a.course), pct = a.total ? Math.round((a.score / a.total) * 100) : 0; return `<li><a href="#/app/pastq/result/${a.id}"><span class="pq-code">${esc(c.code)}</span><span><b>${a.mode === "exam" ? "Exam" : "Practice"} · ${esc(a.label || "")}</b><small>${a.score}/${a.total} · ${R.relTime(a.finishedAt)}</small></span><span class="pq-mini-bar"><i style="width:${pct}%"></i></span><b class="pq-pct">${pct}%</b>${icon("chevron-right")}</a></li>`; };
  function resumeRun() {
    const a = store().active; if (!a) return;
    loadCollections(a.collections || []).then(() => { if (a.qids.every(qOf)) { run = { ...a, similar: null }; R.go("pastq/run"); } else { delete store().active; R.save({ localOnly: true }); R.toast("That session's questions are no longer available.", { icon: "info" }); R.refresh(); } });
  }

  /* ---------- My Mistakes ---------- */
  const mkFilter = { status: "open", course: "" };
  function MistakeNotebook(panel) {
    const all = mistakes().filter((m) => qOf(m.qid));
    const counts = { revise: 0, improving: 0, mastered: 0 }; all.forEach((m) => counts[m.status]++);
    if (!all.length) {
      panel.innerHTML = ui.empty({ icon: "target", title: "No mistakes yet", body: "Questions you miss in practice or exams land here automatically, with the right answer and an explanation, so you can revise them until they stick.", action: ui.link("Browse courses", "pastq", { icon: "book" }) });
      return;
    }
    const courses = [...new Set(all.map((m) => m.course))];
    if (mkFilter.course && !courses.includes(mkFilter.course)) mkFilter.course = "";
    panel.innerHTML = `
      <section class="mk-summary" aria-label="Learning progress">
        ${["revise", "improving", "mastered"].map((s) => `<div class="mk-stat is-${s}"><span>${icon(STATUS[s].icon)}${STATUS[s].label}</span><b data-count="${counts[s]}">${counts[s]}</b></div>`).join("")}
        <div class="mk-bar" aria-hidden="true">${["mastered", "improving", "revise"].map((s) => `<i class="is-${s}" style="flex:${counts[s]}"></i>`).join("")}</div>
      </section>
      <details class="mk-how"><summary>${icon("info")}How mastery works</summary><p>A question moves to <b>Improving</b> when you answer it correctly at least 10 minutes after missing it, so getting it right straight after reading the explanation doesn't count. It's <b>Mastered</b> once you've got it right on two different days, at least a day after the mistake. Getting it wrong again sends it back to <b>Needs revision</b>.</p></details>
      ${dueMistakes().length ? `<article class="pq-cta">${icon("refresh")}<div><b>${R.plural(dueMistakes().length, "question")} due now</b><small>Revise them in one short session</small></div><button type="button" class="btn btn-primary" data-revise-due>Revise due</button></article>` : ""}
      <div class="mk-filters">
        ${ui.segmented("mkstatus", [["open", `To revise ${counts.revise + counts.improving}`], ["revise", "Needs revision"], ["improving", "Improving"], ["mastered", "Mastered"], ["all", "All"]], mkFilter.status).replace('class="segmented"', 'class="segmented mk-seg" aria-label="Filter by learning status"')}
        ${courses.length > 1 ? `<div class="pq-chips" role="group" aria-label="Filter by course">${[["", "All courses"], ...courses.map((c) => [c, course(c)?.code || c])].map(([v, l]) => `<button type="button" class="pq-chip-opt ${mkFilter.course === v ? "is-on" : ""}" aria-pressed="${mkFilter.course === v}" data-mkcourse="${esc(v)}">${esc(l)}</button>`).join("")}</div>` : ""}
      </div>
      <ol class="mk-list"></ol>`;
    const draw = () => {
      const list = all.filter((m) => (mkFilter.status === "all" || (mkFilter.status === "open" ? m.status !== "mastered" : m.status === mkFilter.status)) && (!mkFilter.course || m.course === mkFilter.course));
      const groups = {}; list.forEach((m) => (groups[`${m.course}|${m.topic}`] = groups[`${m.course}|${m.topic}`] || []).push(m));
      R.$(".mk-list", panel).innerHTML = list.length ? Object.entries(groups).map(([k, ms]) => `<li class="mk-group"><h3>${esc(course(ms[0].course)?.code || "")} · ${esc(ms[0].topic)}<small>${ms.length}</small></h3><ol>${ms.map(MistakeItem).join("")}</ol></li>`).join("")
        : `<li>${ui.empty({ icon: "check-circle", title: mkFilter.status === "mastered" ? "Nothing mastered yet" : "All clear here", body: mkFilter.status === "mastered" ? "Keep revising: mastered questions will collect here." : "No questions match this filter." })}</li>`;
    };
    draw();
    R.$$(".mk-stat b[data-count]", panel).forEach((b) => R.countUp(b, Number(b.dataset.count), { from: 0, dur: 600 }));
    panel.addEventListener("click", (e) => {
      const seg = e.target.closest('[data-seg="mkstatus"]');
      if (seg) { mkFilter.status = seg.dataset.value; R.$$('[data-seg="mkstatus"]', panel).forEach((b) => { const on = b === seg; b.classList.toggle("is-on", on); b.setAttribute("aria-checked", String(on)); }); draw(); }
      const cb = e.target.closest("[data-mkcourse]");
      if (cb) { mkFilter.course = cb.dataset.mkcourse; R.$$("[data-mkcourse]", panel).forEach((b) => { const on = b === cb; b.classList.toggle("is-on", on); b.setAttribute("aria-pressed", String(on)); }); draw(); }
      const retry = e.target.closest("[data-retry-q]"); if (retry) startMistakeRun([retry.dataset.retryQ], "Retry");
      const sim = e.target.closest("[data-sim-q]"); if (sim) { const pool = similarPool(qOf(sim.dataset.simQ)).list; if (pool.length) { rememberSimilar(pool.map((x) => x.id)); startRun({ course: qOf(sim.dataset.simQ).course, mode: "practice", qids: pool.map((x) => x.id), limit: null, label: `Similar to a mistake · ${qOf(sim.dataset.simQ).topic}`, entryMode: "similar" }); } }
      if (e.target.closest("[data-revise-due]")) startMistakeRun(dueMistakes().map((m) => m.qid));
    });
  }
  function MistakeItem(m) {
    const q = qOf(m.qid), c = coll(q.collection), hasSim = similarPool(q).list.length > 0;
    const dueTxt = m.status === "mastered" ? "" : m.due <= Date.now() ? "Due now" : `Next revision ${R.inDays(new Date(m.due).toISOString())}`;
    return `<li class="mk-item is-${m.status}">
      <div class="mk-head"><span class="pq-code">${esc(c.code)}</span><small>${esc(c.session)} · Q${q.number}</small>${statusPill(m.status)}</div>
      <p class="mk-q">${esc(q.q)}</p>
      <dl class="cfb-cmp mk-cmp">
        <div class="is-yours"><dt>${icon("x")}Your last wrong answer</dt><dd><b>${KEYS[m.lastChosen]}</b> ${esc(q.options[m.lastChosen] ?? "")}</dd></div>
        <div class="is-right"><dt>${icon("check")}Correct answer</dt><dd><b>${KEYS[q.answer]}</b> ${esc(q.options[q.answer])}</dd></div>
      </dl>
      <p class="mk-meta">${R.plural(m.attempts, "attempt")} · missed ${m.wrongCount}× · last practised ${R.relTime(m.lastAt)}${dueTxt ? ` · <b>${dueTxt}</b>` : ""}${m.quickRetry && m.status === "revise" ? `<br><span class="mk-tip">${icon("info")}You got it right straight after the explanation. Try again later to show it has stuck.</span>` : ""}</p>
      <details class="cfb-why"><summary>Explanation</summary>${ExplanationPanel(q, m.lastChosen)}</details>
      <div class="mk-actions">
        <button type="button" class="btn btn-primary btn-sm" data-retry-q="${q.id}">${icon("refresh")}<span>Retry</span></button>
        ${hasSim ? `<button type="button" class="btn btn-soft btn-sm" data-sim-q="${q.id}">${icon("target")}<span>Similar questions</span></button>` : ""}
        <a class="btn btn-ghost btn-sm" href="${tutorLink(q, m.lastChosen)}">${icon("sparkles")}<span>Ask the tutor</span></a>
        ${(R.learn?.pastqLink(q.course, q.concept) || "").replace('class="btn btn-soft"', 'class="btn btn-soft btn-sm"')}
      </div>${R.formulas?.pastqHTML?.(q.course, q.concept) || ""}</li>`;
  }
  function startMistakeRun(qids, label = "My Mistakes") {
    const list = qids.filter(qOf).slice(0, 20);
    if (!list.length) return;
    const mixed = new Set(list.map((id) => qOf(id).course)).size > 1;
    startRun({ course: qOf(list[0]).course, title: mixed ? "My Mistakes" : null, mode: "practice", qids: shuffle(list), limit: null, label: list.length === 1 ? `${label} · 1 question` : `${label} · ${list.length} questions${mixed ? " · mixed courses" : ""}`, entryMode: "retry" });
  }

  /* ---------- Performance ---------- */
  function PerformancePanel(panel) {
    const p = performance(), mk = mistakes(), mastered = mk.filter((m) => m.status === "mastered").length, weak = weakTopics().slice(0, 5);
    if (!p.attempted) { panel.innerHTML = ui.empty({ icon: "chart", title: "No answers yet", body: "Your accuracy, weak topics and best scores appear here once you start practising. Nothing here is estimated.", action: ui.link("Browse courses", "pastq", { icon: "book" }) }); return; }
    panel.innerHTML = `
      <section class="pq-perf" aria-label="Your performance">
        ${tile("Answered", p.attempted, "clipboard", `${p.unique} different questions`)}
        ${tile("Accuracy", p.accuracy == null ? "—" : R.pct(p.accuracy), "target", "all answers", "", p.accuracy)}
        ${tile("Mistakes mastered", `${mastered}<small>/${mk.length}</small>`, "award", "from My Mistakes", "good")}
        ${tile("Coverage", R.pct(p.coverage), "grid", "of verified questions", "", p.coverage)}
      </section>
      <h2 class="pq-h2">By course</h2>
      <ul class="pq-courseperf">${D.courses.map((c) => { const s = courseStats(c.id); return `<li><a href="#/app/pastq/course/${c.id}"><span class="pq-code">${esc(c.code)}</span><span><b>${esc(c.title)}</b><small>${s.answered ? `${s.seen}/${c.verifiedCount} practised · ${Math.round(s.accuracy)}% accuracy${s.bestExam != null ? ` · best exam ${Math.round(s.bestExam)}%` : ""}` : "Not started"}</small></span><span class="pq-mini-bar"><i style="width:${s.accuracy ?? 0}%"></i></span>${icon("chevron-right")}</a></li>`; }).join("")}</ul>
      <h2 class="pq-h2">Topics to strengthen</h2>
      ${weak.length ? `<ul class="pq-weak">${weak.map((t) => `<li><span><b>${esc(t.topic)}</b><small>${esc(course(t.course)?.code || "")} · missed ${t.errors} of ${t.attempts}</small></span><span class="pq-tbar"><i style="--w:${100 - t.rate * 100}%"></i></span><a class="btn btn-soft btn-sm" href="#/app/pastq/course/${t.course}?topic=${encodeURIComponent(t.topic)}">Practise</a></li>`).join("")}</ul>` : `<p class="pq-muted">${icon("check-circle")}No weak topics detected yet. Topics appear here after at least two attempts with a 30%+ miss rate.</p>`}
      ${store().attempts.some((a) => course(a.course)) ? `<h2 class="pq-h2">Recent sessions</h2><ul class="pq-recent-list">${[...store().attempts].reverse().filter((a) => course(a.course)).slice(0, 6).map(AttemptRow).join("")}</ul>` : ""}`;
    R.$$(".pq-perf .pq-tile b[data-count]", panel).forEach((b) => R.countUp(b, Number(b.dataset.count), { from: 0, dur: 700 }));
  }
  function tile(label, value, ic, sub, tone = "", pct = null) {
    const numeric = typeof value === "number";
    return `<div class="pq-tile ${tone}"><span class="pq-tile-ic">${icon(ic)}</span><span class="pq-tile-label">${label}</span><b ${numeric ? `data-count="${value}"` : ""}>${numeric ? 0 : value}</b><small>${sub}</small>${pct != null ? `<span class="pq-tile-bar"><i style="width:${pct}%"></i></span>` : ""}</div>`;
  }

  /* ======================= CourseSetup ======================= */
  const setup = { by: "paper", session: "", topics: [], count: 10, mode: "practice", timer: "per-q" };
  function CourseSetup(view, cid, query = {}) {
    const c = course(cid);
    if (!c) { view.innerHTML = ui.empty({ icon: "info", title: "Course not found", body: "This course isn't in the question bank.", action: ui.link("Back to Past Questions", "pastq") }); return; }
    const papers = c.collections.map(coll), all = qsInCourse(cid);
    const topics = Object.entries(all.reduce((m, q) => ((m[q.topic] = (m[q.topic] || 0) + 1), m), {})).sort((a, b) => b[1] - a[1]);
    if (setup.course !== cid) Object.assign(setup, { course: cid, by: "paper", session: papers[0].session, topics: [], count: 0 });
    if (query.topic && topics.some(([t]) => t === query.topic)) Object.assign(setup, { by: "topic", topics: [query.topic], count: 0 });
    if (query.session && papers.some((p) => p.session === query.session)) Object.assign(setup, { by: "paper", session: query.session, count: 0 });
    const s = courseStats(cid);
    view.innerHTML = `
      <a class="pq-back" href="#/app/pastq">${icon("arrow-left")}Past Questions</a>
      <section class="pq-setup">
        <header class="pq-setup-head"><span class="pq-code">${esc(c.code)}</span><h1>${esc(c.title)}</h1>
          <p>${esc(inst(c.institution).short)} · ${c.level} Level · ${semName(c.semester)} · ${esc(c.department)}</p>
          <ul class="pq-facts"><li>${icon("calendar")}${c.sessions.map(esc).join(", ")}</li><li>${icon("check-circle")}${c.verifiedCount} verified questions</li>${s.best != null ? `<li>${icon("award")}Best ${Math.round(s.best)}%</li>` : ""}</ul>
          <p class="pq-src-note">${icon("info")}<span>Historical EKSU exam questions. Answers checked and explanations written by Recalro, not EKSU. Questions still under academic review are held back.</span></p></header>
        <form class="pq-setup-form" data-setup>
          <fieldset><legend>Practise by</legend>${segRadio("by", [["paper", "Exam paper"], ["topic", "Topic"], ["mixed", "Mixed"]], setup.by)}</fieldset>
          <fieldset class="pq-by" data-by="paper"><legend class="sr-only">Exam paper</legend><div class="pq-papers">
            ${papers.map((p) => `<label class="pq-paper"><input type="radio" name="session" value="${esc(p.session)}" ${p.session === setup.session ? "checked" : ""}><span class="pq-paper-box"><b>${esc(p.session)} paper</b><small>${p.verifiedCount} of ${p.extractedCount} questions ready${p.heldBack ? ` · ${p.heldBack} held back for review` : ""}${p.programme ? ` · ${esc(p.programme)}` : ""}</small>${p.expectedQuestions > p.extractedCount ? `<small class="pq-partial">${icon("info")}Partial paper: ${p.extractedCount} of ${p.expectedQuestions} questions survive in the scan</small>` : ""}</span></label>`).join("")}
          </div></fieldset>
          <fieldset class="pq-by" data-by="topic"><legend>Topics <small>Choose one or more</small></legend><div class="pq-chips">
            ${topics.map(([t, n]) => `<label class="pq-chip-opt"><input type="checkbox" name="topic" value="${esc(t)}" ${setup.topics.includes(t) ? "checked" : ""}><span>${esc(t)} <small>${n}</small></span></label>`).join("")}
          </div></fieldset>
          <fieldset class="pq-by" data-by="mixed"><p class="pq-hint">${icon("grid")}A shuffled mix from every available paper and topic in ${esc(c.code)}.</p></fieldset>
          <fieldset class="pq-modes"><legend>Mode</legend>
            ${modeTile("practice", "Practice mode", "bulb", "Check each answer as you go, with explanations and similar questions after a mistake.")}
            ${modeTile("exam", "Exam mode", "clock", "A realistic CBT. No answers are shown until you submit; review everything afterwards.")}
          </fieldset>
          <fieldset><legend>Number of questions</legend><div class="pq-count-seg"></div></fieldset>
          <fieldset class="pq-timer-set"><legend>Time</legend>${segRadio("timer", [["per-q", "1 min / question"], ["fast", "45 s / question"], ["none", "Untimed"]], setup.timer)}<p class="pq-hint" data-time-hint></p></fieldset>
          <button type="submit" class="btn btn-primary btn-lg btn-block pq-start">${icon("play")}<span></span></button>
        </form>
      </section>`;
    const form = R.$("[data-setup]", view);
    const pool = () => {
      if (setup.by === "paper") { const p = papers.find((x) => x.session === setup.session); return all.filter((q) => q.collection === p?.id); }
      if (setup.by === "topic") return all.filter((q) => setup.topics.includes(q.topic));
      return all;
    };
    const sync = () => {
      const n = pool().length, opts = [...new Set([5, 10, 20, 40].filter((x) => x < n).concat(n))].filter((x) => x > 0);
      if (!opts.includes(setup.count)) setup.count = setup.by === "paper" ? n : Math.min(10, n);
      R.$$(".pq-by", view).forEach((f) => (f.hidden = f.dataset.by !== setup.by));
      R.$(".pq-count-seg", view).innerHTML = n ? segRadio("count", opts.map((x) => [String(x), x === n ? (setup.by === "paper" ? `Whole paper · ${x}` : `All ${x}`) : String(x)]), String(setup.count)) : `<p class="pq-hint">${icon("info")}Choose at least one topic.</p>`;
      R.$(".pq-timer-set", view).hidden = setup.mode !== "exam";
      const limit = timeLimit(setup.count);
      R.$("[data-time-hint]", view).textContent = limit ? `${fmtTime(limit)} for ${setup.count} questions. The exam submits automatically when time runs out.` : "No time limit. Work at your own pace.";
      const btn = R.$(".pq-start", view); btn.disabled = !n;
      btn.querySelector("span").textContent = !n ? "Choose a topic to start" : `${setup.mode === "exam" ? "Start exam" : "Start practice"} · ${setup.count} question${setup.count > 1 ? "s" : ""}`;
    };
    form.addEventListener("change", (e) => {
      const { name, value, checked } = e.target;
      if (name === "topic") setup.topics = checked ? [...new Set([...setup.topics, value])] : setup.topics.filter((t) => t !== value);
      else if (name === "count") setup.count = Number(value);
      else { setup[name] = value; if (name === "by" || name === "session") setup.count = 0; }
      sync();
    });
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const list = pool(); if (!list.length) return;
      const ids = list.map((x) => x.id), pick = setup.count >= ids.length ? ids : shuffle(ids).slice(0, setup.count);
      const label = setup.by === "paper" ? `${setup.session} paper` : setup.by === "topic" ? (setup.topics.length === 1 ? setup.topics[0] : `${setup.topics.length} topics`) : "Mixed questions";
      startRun({ course: cid, mode: setup.mode, qids: setup.by === "paper" ? byNumber(pick) : shuffle(pick), limit: setup.mode === "exam" ? timeLimit(setup.count) : null, label: `${c.code} · ${label}`, scope: { by: setup.by, session: setup.session, topics: [...setup.topics] } });
    });
    sync();
  }
  const segRadio = (name, opts, value) => `<div class="pq-seg" role="radiogroup">${opts.map(([v, l]) => `<label><input type="radio" name="${name}" value="${esc(v)}" ${v === value ? "checked" : ""}><span>${esc(l)}</span></label>`).join("")}</div>`;
  const timeLimit = (n) => (setup.timer === "none" ? null : n * (setup.timer === "fast" ? 45 : 60));
  const modeTile = (v, title, ic, desc) => `<label class="pq-mode"><input type="radio" name="mode" value="${v}" ${setup.mode === v ? "checked" : ""}><span class="pq-mode-box"><span class="pq-mode-ic">${icon(ic)}</span><span><b>${title}</b><small>${desc}</small></span><span class="pq-mode-tick" aria-hidden="true">${icon("check")}</span></span></label>`;

  /* ======================= CBTWorkspace ======================= */
  function startRun({ course: cid, title = null, mode, qids, limit, label, scope = null, entryMode = null }) {
    run = { id: R.uid(), course: cid, title, collections: [...new Set(qids.map((id) => qOf(id).collection))], mode, qids, answers: {}, checked: {}, flags: [], index: 0, startedAt: Date.now(), limit, label, scope, entryMode, similar: null, xp: 0, streak: 0, bestStreak: 0, finished: false };
    persist();
    R.go("pastq/run");
  }

  function CBTWorkspace(view) {
    if (!run || run.finished || !run.qids.every(qOf)) { R.go(store().active ? "pastq/continue" : "pastq"); return; }
    R.setFocusMode(true);
    const c = course(run.course), exam = run.mode === "exam";
    view.innerHTML = `
      <div class="cbt" data-mode="${run.mode}">
        <header class="cbt-top">
          <button type="button" class="icon-btn" data-exit aria-label="Exit session (progress is saved)">${icon("x")}</button>
          <div class="cbt-title"><b>${esc(run.title || c.code)}</b><small>${exam ? "Exam" : "Practice"} · ${esc((run.label || "").replace(`${c.code} · `, ""))}</small></div>
          ${!exam ? `<span class="cbt-streak" hidden aria-live="polite">${icon("flame")}<b>0</b><span class="sr-only"> correct in a row</span></span>` : ""}
          ${run.limit ? `<div class="cbt-timer" role="timer" aria-label="Time remaining">${icon("clock")}<b>--:--</b></div>` : !exam ? `<span class="cbt-score" aria-label="Correct so far">${icon("check-circle")}<b>0</b></span>` : ""}
          <button type="button" class="btn btn-primary btn-sm cbt-submit" data-submit>${exam ? "Submit" : "Finish"}</button>
        </header>
        <div class="cbt-progress" role="progressbar" aria-label="Questions answered" aria-valuemin="0" aria-valuemax="100"><i></i></div>
        <div class="cbt-body">
          <main class="cbt-main"><div class="cbt-banner" hidden></div><section class="cbt-q" aria-live="polite"></section><div class="cbt-fb"></div></main>
          <aside class="cbt-side" aria-label="Question navigator"></aside>
        </div>
        <nav class="cbt-controls" aria-label="Question controls">
          <button type="button" class="cbt-ctl" data-prev>${icon("arrow-left")}<span>Previous</span></button>
          <button type="button" class="cbt-ctl cbt-pal-btn" data-palette aria-haspopup="dialog">${icon("grid")}<span class="cbt-pos"></span></button>
          <button type="button" class="cbt-ctl cbt-next" data-next><span>Next</span>${icon("arrow-right")}</button>
        </nav>
      </div>`;
    const qBox = R.$(".cbt-q", view), fb = R.$(".cbt-fb", view), side = R.$(".cbt-side", view), banner = R.$(".cbt-banner", view);
    let pending = null, timer = 0;

    /* ExaminationTimer */
    if (run.limit) {
      const tick = () => {
        if (!run || run.finished) { clearInterval(timer); return; }
        const left = run.limit - (Date.now() - run.startedAt) / 1000, el = R.$(".cbt-timer", view);
        if (!el) return;
        el.querySelector("b").textContent = fmtTime(Math.max(0, left));
        el.classList.toggle("is-low", left <= 60);
        if (left <= 0) { clearInterval(timer); R.toast("Time's up. Your exam was submitted.", { icon: "clock" }); finish(); }
        else if (Math.floor(left) === 300 || Math.floor(left) === 60) el.setAttribute("aria-label", `${Math.round(left / 60)} minute${left > 61 ? "s" : ""} remaining`);
      };
      timer = setInterval(tick, 1000);
      tick();
      if (!run) return () => clearInterval(timer); // time ran out while away: already submitted
    }

    const cur = () => (run.similar ? run.similar.qids[run.similar.index] : run.qids[run.index]);
    const isChecked = (id) => (run.similar ? run.similar.checked[id] != null : run.checked[id] != null);
    const chosenOf = (id) => (run.similar ? run.similar.checked[id] : exam ? run.answers[id] : run.checked[id]);

    /* CBTQuestion + AnswerOption */
    function drawQuestion(dir = 0) {
      const id = cur(), q = qOf(id), sim = run.similar;
      const n = sim ? sim.index + 1 : run.index + 1, total = sim ? sim.qids.length : run.qids.length;
      const locked = !exam && isChecked(id), chosen = chosenOf(id) ?? (pending?.id === id ? pending.i : null);
      const flagged = run.flags.includes(id);
      banner.hidden = !sim;
      if (sim) banner.innerHTML = `<span>${icon("target")}<b>Similar questions</b> · ${esc(sim.topic)} · ${n} of ${total}</span><button type="button" class="link-btn" data-sim-exit>Back to question ${sim.returnIndex + 1}</button>`;
      qBox.innerHTML = `
        <div class="cbt-qhead">
          <span class="cbt-qnum">Question ${n}<small> of ${total}</small></span>
          <span class="cbt-tag">${esc(q.topic)}</span>
          ${sim ? "" : `<button type="button" class="cbt-flag ${flagged ? "is-on" : ""}" data-flag aria-pressed="${flagged}">${icon("flag")}<span>${flagged ? "Flagged" : "Flag"}</span></button>`}
        </div>
        <h2 class="cbt-qtext" id="cbtQ">${esc(q.q)}</h2>
        <div class="cbt-opts" role="radiogroup" aria-labelledby="cbtQ">
          ${q.options.map((o, i) => {
            const state = locked ? (i === q.answer ? "is-right" : i === chosen ? "is-wrong" : "is-dim") : "";
            const mark = locked && i === q.answer ? `<span class="cbt-omark">${icon("check")}<span>Correct answer</span></span>` : locked && i === chosen ? `<span class="cbt-omark">${icon("x")}<span>Your answer</span></span>` : "";
            return `<button type="button" role="radio" class="cbt-opt ${state} ${i === chosen ? "is-chosen" : ""}" aria-checked="${i === chosen}" data-opt="${i}" ${locked ? 'aria-disabled="true"' : ""} tabindex="${(chosen ?? 0) === i ? 0 : -1}"><span class="cbt-key">${KEYS[i]}</span><span class="cbt-otext">${esc(o)}</span>${mark}</button>`;
          }).join("")}
        </div>
        ${!exam && !locked ? `<button type="button" class="btn btn-primary btn-lg cbt-check" data-check ${chosen == null ? "disabled" : ""}>${icon("check")}<span>Check answer</span></button>` : ""}
        <p class="cbt-src">${sourceLine(q)}</p>`;
      fb.innerHTML = locked ? feedbackHTML(q, chosen) : "";
      updateChrome();
      if (dir && !R.reducedMotion()) R.animate(qBox, [{ opacity: 0, transform: `translateX(${dir * 24}px)` }, { opacity: 1, transform: "none" }], { duration: 240 });
      R.$(".cbt-main", view).scrollTop = 0;
      if (window.scrollY > 0) window.scrollTo({ top: 0, behavior: R.reducedMotion() ? "auto" : "smooth" });
    }
    function updateChrome() {
      const total = run.qids.length, done = run.qids.filter((id) => (exam ? run.answers[id] != null : run.checked[id] != null)).length;
      const bar = R.$(".cbt-progress", view); bar.querySelector("i").style.width = `${(done / total) * 100}%`; bar.setAttribute("aria-valuenow", String(Math.round((done / total) * 100)));
      const sim = run.similar;
      R.$(".cbt-pos", view).innerHTML = sim ? `${sim.index + 1}<small>/${sim.qids.length}</small>` : `${run.index + 1}<small>/${total}</small>`;
      R.$(".cbt-pal-btn", view).setAttribute("aria-label", `Question navigator. Question ${run.index + 1} of ${total}, ${done} answered`);
      R.$("[data-prev]", view).disabled = sim ? sim.index === 0 : run.index === 0;
      const last = sim ? sim.index === sim.qids.length - 1 : run.index === total - 1;
      R.$(".cbt-next span", view).textContent = last ? (sim ? "Done" : exam ? "Review" : "Finish") : "Next";
      const score = R.$(".cbt-score b", view); if (score) score.textContent = run.qids.filter((id) => run.checked[id] === qOf(id).answer).length;
      side.innerHTML = paletteHTML();
    }

    /* QuestionNavigator / QuestionPalette */
    function paletteHTML() {
      const counts = { ans: 0, flag: run.flags.length };
      const cells = run.qids.map((id, i) => {
        const q = qOf(id), a = exam ? run.answers[id] : run.checked[id];
        if (a != null) counts.ans++;
        const st = a == null ? "unanswered" : exam ? "answered" : a === q.answer ? "correct" : "incorrect";
        const flag = run.flags.includes(id);
        return `<button type="button" class="pal-cell is-${st} ${flag ? "is-flag" : ""} ${i === run.index && !run.similar ? "is-cur" : ""}" data-goto="${i}" aria-label="Question ${i + 1}, ${st}${flag ? ", flagged" : ""}${i === run.index ? ", current" : ""}" ${i === run.index ? 'aria-current="step"' : ""}>${i + 1}${flag ? `<i>${icon("flag")}</i>` : ""}${!exam && a != null ? `<em>${icon(a === q.answer ? "check" : "x")}</em>` : ""}</button>`;
      }).join("");
      return `<div class="pal-head"><b>Questions</b><span>${counts.ans}/${run.qids.length} answered</span></div>
        <div class="pal-grid">${cells}</div>
        <ul class="pal-legend"><li><i class="lg-ans"></i>${exam ? "Answered" : "Correct / incorrect"}</li><li><i class="lg-un"></i>Unanswered</li><li><i class="lg-flag">${icon("flag")}</i>Flagged (${counts.flag})</li><li><i class="lg-cur"></i>Current</li></ul>`;
    }
    function openPalette() {
      R.sheet({ title: "Question navigator", body: `${paletteHTML()}${exam ? `<button type="button" class="btn btn-primary btn-block pal-submit" data-psubmit>Submit exam</button>` : ""}`, cls: "pal-sheet", onOpen(d, close) {
        d.addEventListener("click", (e) => {
          const g = e.target.closest("[data-goto]"); if (g) { close(); goTo(Number(g.dataset.goto)); }
          if (e.target.closest("[data-psubmit]")) { close(); setTimeout(confirmSubmit, 220); }
        });
        d.querySelector(".pal-cell.is-cur")?.focus();
      }, onClose: () => R.$("[data-palette]", view)?.focus() });
    }

    /* Selection and navigation */
    function select(i) {
      const id = cur();
      if (!exam && isChecked(id)) return;
      if (exam) { run.answers[id] = i; persist(); } else pending = { id, i };
      R.$$(".cbt-opt", qBox).forEach((b, k) => { const on = k === i; b.classList.toggle("is-chosen", on); b.setAttribute("aria-checked", String(on)); b.tabIndex = on ? 0 : -1; });
      const btn = R.$$(".cbt-opt", qBox)[i];
      R.animate(btn, [{ transform: "scale(1)" }, { transform: "scale(.985)" }, { transform: "scale(1)" }], { duration: 180 });
      const chk = R.$("[data-check]", qBox); if (chk) chk.disabled = false;
      updateChrome();
    }
    function goTo(i, dir) {
      if (run.similar) return;
      if (i < 0 || i >= run.qids.length) return;
      const d = dir ?? Math.sign(i - run.index);
      run.index = i; pending = null; drawQuestion(d); persist();
      R.$(".cbt-qtext", view)?.setAttribute("tabindex", "-1"); R.$(".cbt-qtext", view)?.focus({ preventScroll: true });
    }
    function next() {
      const sim = run.similar;
      if (sim) { if (sim.index < sim.qids.length - 1) { sim.index++; pending = null; drawQuestion(1); } else endSimilar(); return; }
      if (run.index < run.qids.length - 1) goTo(run.index + 1, 1);
      else if (exam) confirmSubmit(); else confirmFinish();
    }
    function prev() {
      const sim = run.similar;
      if (sim) { if (sim.index > 0) { sim.index--; pending = null; drawQuestion(-1); } return; }
      goTo(run.index - 1, -1);
    }

    /* Practice mode: check, feedback, streaks, similar questions */
    function check() {
      const id = cur(), q = qOf(id);
      if (!pending || pending.id !== id) return;
      const chosen = pending.i, correct = chosen === q.answer;
      const before = mastery((entriesByQ().get(id) || []));
      if (run.similar) run.similar.checked[id] = chosen; else run.checked[id] = chosen;
      pending = null;
      const reward = rewardFor(id, correct);
      run.xp += reward.xp;
      if (!run.similar) { run.streak = correct ? run.streak + 1 : 0; run.bestStreak = Math.max(run.bestStreak, run.streak); }
      R.record(entry(q, chosen, run.similar ? "similar" : run.entryMode || "practice", reward), R.$(".cbt-opt.is-chosen", qBox));
      persist();
      drawQuestion(0);
      const after = mastery(entriesByQ().get(id) || []);
      const panel = R.$(".cbt-fb > section", view);
      R.animate(panel, [{ opacity: 0, transform: "translateY(14px)" }, { opacity: 1, transform: "none" }], { duration: 320, easing: "cubic-bezier(.2,.9,.3,1)" });
      if (correct) R.animate(R.$(".cbt-opt.is-right", qBox), [{ transform: "scale(1)" }, { transform: "scale(1.02)" }, { transform: "scale(1)" }], { duration: 360, easing: "cubic-bezier(.3,1.6,.5,1)" });
      else R.animate(R.$(".cbt-opt.is-wrong", qBox), [{ transform: "translateX(0)" }, { transform: "translateX(-5px)" }, { transform: "translateX(5px)" }, { transform: "translateX(0)" }], { duration: 300 });
      drawStreak(correct);
      if (correct && before && before.status !== "mastered" && after?.status === "mastered") { R.toast(`Mastered! "${q.topic}" mistake is now solid.`, { icon: "award" }); R.burst(R.$(".cbt-opt.is-right", qBox), { count: 22, spread: 110 }); }
      else if (correct && before?.status === "revise" && after?.status === "improving") R.toast("Improving: that mistake is starting to stick.", { icon: "chart" });
      setTimeout(() => panel?.scrollIntoView({ block: "nearest", behavior: R.reducedMotion() ? "auto" : "smooth" }), 120);
      R.$(".cbt-fb [data-focus]", view)?.focus({ preventScroll: true });
    }
    function drawStreak(correct) {
      const el = R.$(".cbt-streak", view); if (!el || run.similar) return;
      el.hidden = run.streak < 2; el.querySelector("b").textContent = run.streak;
      if (correct && run.streak >= 2) R.animate(el, [{ transform: "scale(.7)" }, { transform: "scale(1.15)" }, { transform: "scale(1)" }], { duration: 380, easing: "cubic-bezier(.3,1.6,.5,1)" });
      if (correct && (run.streak === 3 || run.streak === 5 || run.streak % 10 === 0)) { R.toast(`${run.streak} in a row! Keep it going.`, { icon: "flame" }); R.burst(el, { count: 12, spread: 60 }); }
    }
    function feedbackHTML(q, chosen) {
      const correct = chosen === q.answer;
      const tutorBtn = `${R.learn?.pastqLink(q.course, q.concept) || ""}<a class="btn btn-ghost" href="${tutorLink(q, chosen)}">${icon("sparkles")}<span>Ask the AI tutor</span></a>`;
      if (correct) return `<section class="cfb cfb-good" role="status">
          <h3>${icon("check-circle")}<span>Correct!</span>${xpChip(q)}</h3>
          <p class="cfb-lead">${KEYS[q.answer]}. ${esc(q.options[q.answer])}</p>
          <details class="cfb-why"><summary>Why this is right</summary>${ExplanationPanel(q, chosen)}</details>
          <div class="cfb-actions"><button type="button" class="btn btn-primary" data-continue data-focus>${continueLabel()}${icon("arrow-right")}</button></div></section>`;
      const sim = run.similar ? { list: [] } : similarPool(q, doneInRun(), run.qids);
      return `<section class="cfb cfb-bad" role="status">
          <h3>${icon("bulb")}<span>Not quite. Let's understand why.</span></h3>
          <dl class="cfb-cmp">
            <div class="is-yours"><dt>${icon("x")}Your answer</dt><dd><b>${KEYS[chosen]}</b> ${esc(q.options[chosen])}</dd></div>
            <div class="is-right"><dt>${icon("check")}Correct answer</dt><dd><b>${KEYS[q.answer]}</b> ${esc(q.options[q.answer])}</dd></div>
          </dl>
          ${ExplanationPanel(q, chosen, true)}
          ${R.formulas?.pastqHTML?.(q.course, q.concept) || ""}
          <p class="cfb-saved">${icon("bookmark")}<span>Added to <a href="#/app/pastq/mistakes">My Mistakes</a> so you can revise it later.</span></p>
          ${run.similar ? `<div class="cfb-actions"><button type="button" class="btn btn-primary" data-continue data-focus>${continueLabel()}${icon("arrow-right")}</button>${tutorBtn}</div>`
            : sim.list.length ? `<div class="cfb-sim"><p><b>Would you like to practise similar questions before continuing?</b><small>${R.plural(sim.list.length, "verified question")} on ${sim.sameConcept ? `the same idea (${esc(human(q.concept))})` : esc(q.topic)}. You'll come straight back here afterwards.</small></p>
              <div class="cfb-actions"><button type="button" class="btn btn-primary" data-similar data-focus>${icon("target")}<span>Practise similar questions</span></button>${tutorBtn}<button type="button" class="btn btn-soft" data-continue>${continueLabel()}${icon("arrow-right")}</button></div></div>`
            : `<div class="cfb-actions"><button type="button" class="btn btn-primary" data-continue data-focus>${continueLabel()}${icon("arrow-right")}</button>${tutorBtn}</div>`}
        </section>`;
    }
    const xpChip = (q) => { const e = [...R.state.activity].reverse().find((a) => a.t === "pastq" && a.qid === q.id); return run.similar || !e ? "" : e.xp ? `<span class="cfb-xp">+${e.xp} XP</span>` : `<span class="cfb-xp is-none" title="XP is earned once per question per day">Practice · no XP</span>`; };
    const doneInRun = () => run.qids.filter((id) => (exam ? run.answers[id] != null : run.checked[id] != null));
    const continueLabel = () => { const sim = run.similar; if (sim) return sim.index < sim.qids.length - 1 ? "Next similar question" : "Finish similar questions"; return run.index < run.qids.length - 1 ? "Continue to next question" : "See results"; };
    function startSimilar() {
      const q = qOf(cur()), pool = similarPool(q, doneInRun(), run.qids).list;
      if (!pool.length) return;
      rememberSimilar(pool.map((x) => x.id));
      run.similar = { topic: q.topic, qids: pool.map((x) => x.id), index: 0, checked: {}, returnIndex: run.index };
      pending = null; drawQuestion(1);
    }
    function endSimilar() {
      const sim = run.similar, right = sim.qids.filter((id) => sim.checked[id] === qOf(id).answer).length;
      run.similar = null;
      qBox.innerHTML = `<div class="sim-done"><span class="sim-done-ic">${icon(right === sim.qids.length ? "award" : "target")}</span><h2>${right} of ${sim.qids.length} similar questions right</h2>
        <p>${right === sim.qids.length ? `${esc(sim.topic)} is clicking. Nice work.` : `Keep an eye on ${esc(sim.topic)}. Missed ones are in My Mistakes.`}</p>
        <button type="button" class="btn btn-primary btn-lg" data-resume data-focus>${run.index < run.qids.length - 1 ? `Continue to question ${run.index + 2}` : "See results"}${icon("arrow-right")}</button></div>`;
      fb.innerHTML = ""; banner.hidden = true; updateChrome();
      if (right === sim.qids.length) R.burst(R.$(".sim-done-ic", view), { count: 16, spread: 80 });
      R.animate(qBox.firstElementChild, [{ opacity: 0, transform: "scale(.96)" }, { opacity: 1, transform: "none" }], { duration: 300 });
      R.$("[data-resume]", view).focus();
    }

    /* SubmissionConfirmation */
    function confirmSubmit() {
      const total = run.qids.length, answered = run.qids.filter((id) => run.answers[id] != null).length, left = run.limit ? run.limit - (Date.now() - run.startedAt) / 1000 : null;
      R.sheet({ title: "Submit your exam?", cls: "submit-sheet", body: `<ul class="sub-stats">
          <li class="is-ans"><b>${answered}</b><span>Answered</span></li>
          <li class="${total - answered ? "is-warn" : ""}"><b>${total - answered}</b><span>Unanswered</span></li>
          <li><b>${run.flags.length}</b><span>Flagged</span></li>
          ${left != null ? `<li><b>${fmtTime(left)}</b><span>Time left</span></li>` : ""}</ul>
        ${total - answered ? `<p class="sub-warn">${icon("info")}Unanswered questions are marked incorrect.</p>` : ""}
        <div class="sub-actions"><button type="button" class="btn btn-ghost" data-close>Return to exam</button><button type="button" class="btn btn-primary" data-dosubmit>Submit now</button></div>`,
        onOpen(d, close) { d.querySelector("[data-dosubmit]").addEventListener("click", () => { close(); finish(); }); } });
    }
    async function confirmFinish() {
      const left = run.qids.filter((id) => run.checked[id] == null).length;
      if (left && !(await R.confirm({ title: "Finish practice?", body: `${R.plural(left, "question")} not checked yet. Your results will include only the questions you checked.`, confirmLabel: "Finish", cancelLabel: "Keep practising" }))) return;
      finish();
    }

    /* Finish → stored attempt → results */
    function finish() {
      if (run.finished) return;
      clearInterval(timer);
      run.finished = true;
      const answers = exam ? run.answers : run.checked;
      const qids = exam ? run.qids : run.qids.filter((id) => run.checked[id] != null);
      const score = qids.filter((id) => answers[id] === qOf(id).answer).length;
      let xp = run.xp;
      if (exam) {
        const entries = run.qids.filter((id) => run.answers[id] != null).map((id) => { const q = qOf(id); return entry(q, run.answers[id], "exam", rewardFor(id, run.answers[id] === q.answer)); });
        // Completion bonus only for a genuine attempt (at least 5 questions, 60% answered).
        if (run.qids.length >= 5 && entries.length >= run.qids.length * 0.6) entries.push({ t: "pastq-exam", course: run.course, xp: R.content.xp.examFinish });
        xp = R.sum(entries, (e) => e.xp);
        if (entries.length) R.record(entries);
      }
      const attempt = { id: run.id, course: run.course, collections: run.collections, label: run.label, scope: run.scope, mode: run.mode, qids, answers: { ...answers }, flags: [...run.flags], score, total: qids.length, planned: run.qids.length, xp, bestStreak: run.bestStreak, startedAt: new Date(run.startedAt).toISOString(), finishedAt: new Date().toISOString(), durationSec: Math.round((Date.now() - run.startedAt) / 1000), limit: run.limit };
      store().attempts.push(attempt); delete store().active; R.save();
      run = null;
      R.go(`pastq/result/${attempt.id}`);
    }

    /* Events */
    view.addEventListener("click", (e) => {
      const o = e.target.closest("[data-opt]"); if (o) { select(Number(o.dataset.opt)); return; }
      if (e.target.closest("[data-check]")) check();
      if (e.target.closest("[data-continue]")) next();
      if (e.target.closest("[data-similar]")) startSimilar();
      if (e.target.closest("[data-sim-exit]")) { run.similar = null; pending = null; drawQuestion(-1); }
      if (e.target.closest("[data-resume]")) { if (run.index < run.qids.length - 1) goTo(run.index + 1, 1); else confirmFinish(); }
      if (e.target.closest("[data-next]")) next();
      if (e.target.closest("[data-prev]")) prev();
      if (e.target.closest("[data-palette]")) openPalette();
      const g = e.target.closest(".cbt-side [data-goto]"); if (g) goTo(Number(g.dataset.goto));
      if (e.target.closest("[data-flag]")) { const id = cur(); run.flags = run.flags.includes(id) ? run.flags.filter((x) => x !== id) : [...run.flags, id]; const f = R.$("[data-flag]", qBox), on = run.flags.includes(id); f.classList.toggle("is-on", on); f.setAttribute("aria-pressed", String(on)); f.querySelector("span").textContent = on ? "Flagged" : "Flag"; R.animate(f, [{ transform: "rotate(0)" }, { transform: "rotate(-12deg)" }, { transform: "rotate(0)" }], { duration: 280 }); updateChrome(); persist(); }
      if (e.target.closest("[data-submit]")) { if (exam) confirmSubmit(); else confirmFinish(); }
      if (e.target.closest("[data-exit]")) R.go("pastq/continue");
    });
    const onKey = (e) => {
      if (!view.isConnected || document.querySelector("dialog[open]") || /INPUT|TEXTAREA/.test(document.activeElement?.tagName)) return;
      const k = e.key.toLowerCase(), idx = ["1", "2", "3", "4"].indexOf(k) >= 0 ? Number(k) - 1 : ["a", "b", "c", "d"].indexOf(k);
      const onOpt = document.activeElement?.classList.contains("cbt-opt"), nOpts = R.$$(".cbt-opt", qBox).length;
      if (idx >= 0 && idx < nOpts && !e.metaKey && !e.ctrlKey) { e.preventDefault(); select(idx); R.$$(".cbt-opt", qBox)[idx]?.focus(); }
      else if (onOpt && (e.key === "ArrowDown" || e.key === "ArrowUp")) { e.preventDefault(); const opts = R.$$(".cbt-opt", qBox), i = opts.indexOf(document.activeElement), n = (i + (e.key === "ArrowDown" ? 1 : -1) + opts.length) % opts.length; opts[n].focus(); if (exam || !isChecked(cur())) select(n); }
      else if (e.key === "Enter" && !e.target.closest("button:not(.cbt-opt), a")) { e.preventDefault(); if (R.$("[data-check]:not([disabled])", qBox)) check(); else if (!exam && isChecked(cur())) next(); else if (exam) next(); }
      else if (e.key === "ArrowRight" && !onOpt) next();
      else if (e.key === "ArrowLeft" && !onOpt) prev();
      else if (k === "f" && !run.similar) R.$("[data-flag]", qBox)?.click();
    };
    document.addEventListener("keydown", onKey);
    drawQuestion();
    if (!exam) { R.$(".cbt-streak", view).hidden = run.streak < 2; R.$(".cbt-streak b", view).textContent = run.streak; }
    return () => { clearInterval(timer); document.removeEventListener("keydown", onKey); R.setFocusMode(false); };
  }

  /* ---------- ExplanationPanel ---------- */
  function ExplanationPanel(q, chosen, open) {
    const x = q.explanation || {};
    return `<div class="exp ${open ? "is-open" : ""}">
      ${open ? `<h4>${icon("book")}Explanation</h4>` : ""}
      ${md(x.concept)}
      ${x.formula || x.given ? `<dl class="exp-grid">${x.formula ? `<div><dt>Formula</dt><dd class="exp-math">${esc(x.formula)}</dd></div>` : ""}${x.given ? `<div><dt>Given</dt><dd class="exp-math">${esc(x.given)}</dd></div>` : ""}</dl>` : ""}
      ${x.steps?.length ? `<p class="exp-label">Working</p><ol class="exp-steps">${x.steps.map((s) => `<li class="exp-math">${esc(s)}</li>`).join("")}</ol>` : ""}
      ${x.result ? `<p class="exp-result">${icon("check-circle")}<span><b>Answer:</b> ${esc(x.result)}</span></p>` : ""}
      ${x.why ? md(x.why) : ""}
      ${chosen != null && chosen !== q.answer && x.wrong?.[chosen] ? `<p class="exp-wrong"><b>Why ${KEYS[chosen]} is wrong:</b> ${R.md(x.wrong[chosen]).replace(/^<p>|<\/p>$/g, "")}</p>` : chosen != null && chosen !== q.answer ? `<p class="exp-wrong"><b>Why not ${KEYS[chosen]}?</b> “${esc(q.options[chosen])}” doesn't match the explanation above. Compare it with ${KEYS[q.answer]}, “${esc(q.options[q.answer])}”, the option that does.</p>` : ""}
      ${x.mistake ? `<p class="exp-mistake">${icon("info")}<span><b>Common mistake:</b> ${esc(x.mistake)}</span></p>` : ""}
      ${q.note ? `<p class="exp-note">${icon("file")}<span><b>About the original paper:</b> ${esc(q.note)}</span></p>` : ""}
    </div>`;
  }

  /* ======================= ExaminationResults + AnswerReview ======================= */
  function ExaminationResults(view, attemptId) {
    R.setFocusMode(false);
    const a = store().attempts.find((x) => x.id === attemptId), c = a && course(a.course);
    if (!a || !c || !a.qids.every(qOf)) { view.innerHTML = ui.empty({ icon: "info", title: "Result not found", body: "This attempt isn't stored in this browser, or its questions are no longer available.", action: ui.link("Back to Past Questions", "pastq") }); return; }
    const pct = a.total ? Math.round((a.score / a.total) * 100) : 0;
    const unanswered = a.qids.filter((id) => a.answers[id] == null).length, answered = a.total - unanswered, wrong = answered - a.score;
    const accuracy = answered ? Math.round((a.score / answered) * 100) : 0;
    const byTopic = {}; a.qids.forEach((id) => { const q = qOf(id); const t = (byTopic[q.topic] = byTopic[q.topic] || { n: 0, ok: 0 }); t.n++; if (a.answers[id] === q.answer) t.ok++; });
    const revise = Object.entries(byTopic).filter(([, v]) => v.ok / v.n < 0.7).sort((x, y) => x[1].ok / x[1].n - y[1].ok / y[1].n);
    const mistakesHere = a.qids.filter((id) => a.answers[id] !== qOf(id).answer);
    const prev = store().attempts.filter((x) => x.course === a.course && x.mode === a.mode && x.finishedAt < a.finishedAt && x.total);
    const prevBest = prev.length ? Math.max(...prev.map((x) => (x.score / x.total) * 100)) : null, last = prev[prev.length - 1];
    const lastPct = last ? Math.round((last.score / last.total) * 100) : null;
    const isPB = prevBest != null && pct > prevBest && a.total >= 5;
    const title = !a.total ? "No answers checked" : pct === 100 ? "Perfect score!" : pct >= 70 ? "You're exam-ready on this set" : pct >= 50 ? "Getting there" : "Lots to learn from";
    view.innerHTML = `
      <a class="pq-back" href="#/app/pastq">${icon("arrow-left")}Past Questions</a>
      <section class="pq-res ${pct >= 70 ? "is-pass" : ""}">
        <div class="pq-res-ring">${ui.ring(pct, { size: 150, stroke: 12, tone: pct >= 70 ? "teal" : "orange", label: `${pct}%`, sub: `${a.score}/${a.total}` })}</div>
        <div class="pq-res-copy"><span class="eyebrow">${esc(c.code)} · ${a.mode === "exam" ? "Exam mode" : "Practice mode"} · ${esc((a.label || "").replace(`${c.code} · `, ""))}</span><h1>${title}</h1>
          <div class="pq-badges">${isPB ? `<span class="pq-badge is-pb">${icon("trophy")}New personal best</span>` : ""}${lastPct != null && pct > lastPct ? `<span class="pq-badge is-up">${icon("arrow-up")}Up ${pct - lastPct}% on last time</span>` : ""}${a.bestStreak >= 3 ? `<span class="pq-badge">${icon("flame")}${a.bestStreak} in a row</span>` : ""}</div>
          <p>${a.mode === "exam" ? `You answered ${answered} of ${a.total} questions in ${fmtTime(a.durationSec)}${a.limit ? ` (limit ${fmtTime(a.limit)})` : ""}.` : `You checked ${a.total} of ${a.planned || a.total} questions in ${fmtTime(a.durationSec)}.`} The 70% line is a practice target, not an official pass mark.</p>
          <ul class="pq-res-stats"><li class="good">${icon("check")}<b>${a.score}</b>correct</li><li class="bad">${icon("x")}<b>${wrong}</b>incorrect</li>${a.mode === "exam" ? `<li>${icon("info")}<b>${unanswered}</b>unanswered</li>` : ""}<li>${icon("target")}<b>${accuracy}%</b>accuracy</li><li>${icon("clock")}<b>${fmtTime(a.durationSec)}</b>time</li><li>${icon("bolt")}<b>+${a.xp}</b>XP</li></ul>
          <div class="pq-res-actions">
            ${mistakesHere.length ? ui.btn(`Practise my ${mistakesHere.length} mistake${mistakesHere.length > 1 ? "s" : ""}`, { icon: "target", attrs: "data-mistakes" }) : ""}
            ${ui.link("Try again", `pastq/course/${c.id}`, { tone: "soft", icon: "refresh" })}
            ${ui.link("My Mistakes", "pastq/mistakes", { tone: "ghost" })}
          </div></div>
      </section>
      ${revise.length ? `<section class="card pq-revise"><div class="card-head"><div class="card-title"><span class="card-icon">${icon("bulb")}</span><h2>Recommended revision</h2></div></div><ul>${revise.slice(0, 4).map(([t, v]) => `<li><span><b>${esc(t)}</b><small>${v.ok} of ${v.n} right</small></span><a class="btn btn-soft btn-sm" href="#/app/pastq/course/${c.id}?topic=${encodeURIComponent(t)}">Practise topic</a></li>`).join("")}</ul></section>` : ""}
      ${Object.keys(byTopic).length ? ui.card(`<ul class="pq-topics">${Object.entries(byTopic).map(([t, v]) => `<li><span>${esc(t)}</span><span class="pq-tbar"><i style="--w:${(v.ok / v.n) * 100}%" class="${v.ok / v.n >= 0.7 ? "ok" : ""}"></i></span><b>${v.ok}/${v.n}</b></li>`).join("")}</ul>`, { title: "By topic", icon: "chart" }) : ""}
      <section class="pq-review" aria-labelledby="pqRevTitle">
        <div class="pq-review-head"><h2 id="pqRevTitle">Answer review</h2>
          <div class="segmented" role="radiogroup" aria-label="Show questions">${[["all", `All ${a.total}`], ["wrong", `Incorrect ${mistakesHere.length}`], ["flag", `Flagged ${a.flags.length}`]].map(([v, l], i) => `<button type="button" role="radio" aria-checked="${i === 0}" class="${i === 0 ? "is-on" : ""}" data-rfilter="${v}">${l}</button>`).join("")}</div></div>
        <ol class="pq-rlist">${a.qids.map((id, i) => AnswerReviewItem(qOf(id), a.answers[id], a.flags.includes(id), i)).join("")}</ol>
      </section>`;
    R.$$(".pq-tbar i", view).forEach((el, i) => R.animate(el, [{ width: 0 }, { width: getComputedStyle(el).getPropertyValue("--w") }], { duration: 700, delay: 200 + i * 90, easing: "cubic-bezier(.3,1.2,.5,1)", fill: "backwards" }));
    if ((pct >= 70 && a.total >= 5) || isPB) setTimeout(() => R.burst(R.$(".pq-res-ring", view), { count: 26, spread: 130 }), 350);
    view.addEventListener("click", (e) => {
      const f = e.target.closest("[data-rfilter]");
      if (f) {
        R.$$("[data-rfilter]", view).forEach((b) => { const on = b === f; b.classList.toggle("is-on", on); b.setAttribute("aria-checked", String(on)); });
        R.$$(".pq-ritem", view).forEach((li) => (li.hidden = f.dataset.rfilter === "wrong" ? li.dataset.ok === "1" : f.dataset.rfilter === "flag" ? li.dataset.flag !== "1" : false));
      }
      if (e.target.closest("[data-mistakes]")) startRun({ course: a.course, mode: "practice", qids: mistakesHere, limit: null, label: `${c.code} · Mistakes from this session`, entryMode: "retry" });
    });
  }
  function AnswerReviewItem(q, chosen, flagged, i) {
    const ok = chosen === q.answer, none = chosen == null;
    return `<li class="pq-ritem ${ok ? "is-ok" : "is-bad"}" data-ok="${ok ? 1 : 0}" data-flag="${flagged ? 1 : 0}">
      <div class="pq-rq"><span class="pq-rn">${i + 1}</span><b>${esc(q.q)}</b><span class="pq-rstate">${icon(ok ? "check-circle" : "x")}${ok ? "Correct" : none ? "Unanswered" : "Incorrect"}</span></div>
      <p class="pq-ra ${ok ? "good" : "bad"}">Your answer: ${none ? "<i>Not answered</i>" : `<b>${KEYS[chosen]}</b> ${esc(q.options[chosen])}`}${flagged ? ` <span class="pq-rflag">${icon("flag")}Flagged</span>` : ""}</p>
      ${ok ? "" : `<p class="pq-ra good">Correct answer: <b>${KEYS[q.answer]}</b> ${esc(q.options[q.answer])}</p>`}
      <details class="cfb-why" ${ok ? "" : "open"}><summary>Explanation</summary>${ExplanationPanel(q, chosen)}</details>
      ${ok ? "" : (R.learn?.pastqLink(q.course, q.concept) || "").replace('class="btn btn-soft"', 'class="btn btn-soft btn-sm"') + (R.formulas?.pastqHTML?.(q.course, q.concept) || "")}
      <p class="cbt-src">${sourceLine(q)}</p></li>`;
  }

  R.pastq = { performance, collections: () => D.collections, mistakes, dueCount: () => dueMistakes().length,
    // Resolves once the public (or local pilot) catalogue is known; hasCourse is false for withheld courses.
    load: () => loadIndex(), hasCourse: (id) => D.courses.some((c) => c.id === id), courses: () => D.courses };
})();
