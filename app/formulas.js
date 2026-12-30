/* ==========================================================================
   Formula Quest: the always-loaded part. Index, evidence, mastery, revision
   schedule and rewards. The path, challenges and simulations are separate files,
   loaded the first time the page is opened (see "Page" at the end).

   There is no second learning engine here:
     - answers are ordinary learning activity (R.record, t:"learn", kind:"formula"),
       so XP, streaks, levels, accuracy and quests work as they do everywhere;
     - revision uses the same spaced-repetition store as flashcards. A formula and
       its flashcard share one schedule (key "lib-<formula id>.card");
     - saving uses the same Knowledge Vault ids as lessons ("lib-<formula id>").

   Mastery is never stored. It is worked out from recorded answers each time, so
   it cannot be faked by opening a page, and it is lost when recall fades.
   ========================================================================== */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.RecalroFormulaRules = api;
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  const LATER = 20 * 36e5; // the next day, allowing for studying a little earlier than yesterday
  /* evidence: answers for one formula, oldest first: {at, skill, correct, assisted, retry}
     card: its revision schedule {due, lastRating, interval} or null; retention: 0..1 or null */
  function mastery({ evidence, skills, opened = false, learned = false, card = null, retention = null, now = Date.now() }) {
    const real = evidence.filter((a) => !a.retry), solo = real.filter((a) => a.correct && !a.assisted), solved = {};
    skills.forEach((s) => { solved[s] = solo.filter((a) => a.skill === s).length; });
    const recent = real.slice(-10), acc = recent.length ? recent.filter((a) => a.correct && !a.assisted).length / recent.length : 0;
    const first = solo.find((a) => a.skill === "recall"), t0 = first ? Date.parse(first.at) : null;
    const later = !!first && solo.some((a) => a.skill === "recall" && Date.parse(a.at) - t0 >= LATER);
    const lastRecall = [...real].reverse().find((a) => a.skill === "recall"), lastTwo = real.slice(-2);
    const understood = solved.recall >= 1 && solved.variables >= 1;
    const practising = understood && solo.length >= 5 && skills.filter((s) => solved[s]).length >= Math.ceil(skills.length / 2);
    const retained = practising && later;
    const mastered = retained && skills.every((s) => solved[s] >= 2) && acc >= 0.8 && !!lastRecall?.correct;
    const base = mastered ? "mastered" : retained ? "retained" : practising ? "practising" : understood ? "understood" : learned ? "learning" : opened || real.length ? "discovered" : "new";
    const due = !!card?.due && Date.parse(card.due) <= now;
    const slipped = lastTwo.length === 2 && lastTwo.every((a) => !a.correct), faded = due && retention != null && retention < 0.8;
    const revise = understood && (slipped || (lastRecall && !lastRecall.correct) || faded);
    const pct = Math.round(100 * (0.7 * (skills.reduce((n, s) => n + Math.min(2, solved[s]) / 2, 0) / Math.max(1, skills.length)) + (later ? 0.2 : 0) + (acc >= 0.8 && real.length >= 5 ? 0.1 : 0)));
    const NAME = { recall: "Rebuild it from memory", variables: "Say what each symbol means", units: "Give the unit of each quantity", rearrange: "Rearrange it", apply: "Use it in a problem" };
    const needs = [];
    if (!learned && !real.length) needs.push("Start with the introduction");
    if (revise) needs.push(faded && !slipped ? "Recall it again: it's due and starting to fade" : "Fix your latest mistakes");
    skills.forEach((s) => { if (solved[s] < 2) needs.push(`${NAME[s]} without hints (${solved[s]} of 2)`); });
    if (first && !later) needs.push("Recall it again on a later day");
    if (real.length >= 5 && acc < 0.8) needs.push("Get 8 of your last 10 answers right without hints");
    return { state: revise ? "revision" : base, base, pct, solved, needs, acc, tries: real.length, solo: solo.length, later, due, lastAt: real.length ? real[real.length - 1].at : null };
  }
  /* How well a formula is remembered, from its revision schedule. */
  function recallLabel(m, card, now = Date.now()) {
    if (!card?.due) return { id: "none", label: "Not scheduled yet" };
    if (card.lastRating === "Again") return { id: "weak", label: "Needs reinforcement" };
    if (Date.parse(card.due) <= now) return { id: "due", label: "Due today" };
    if (m.state === "mastered") return { id: "mastered", label: "Mastered" };
    return card.interval >= 6 ? { id: "strong", label: "Strong recall" } : { id: "improving", label: "Improving" };
  }
  /* Every node of a path, in order. Optional nodes never block the next one. */
  function nodesOf(path) {
    const out = [];
    path.units.forEach((u, ui) => {
      const add = (kind, extra) => out.push({ id: `${extra?.formula || u.id}/${kind}`, kind, unit: u.id, ui, ...extra });
      u.formulas.forEach((id, i) => {
        add("learn", { formula: id }); add("recall", { formula: id }); add("apply", { formula: id });
        if (u.sim === id) add("sim", { optional: true });
        if (i === 1 && u.formulas.length > 3) add("mixed", { formulas: u.formulas.slice(0, 2) });
      });
      add("review", { formulas: u.formulas }); add("timed", { formulas: u.formulas, optional: true });
      add("mastery", { formulas: u.formulas }); add("reward");
    });
    return out;
  }
  /* rating for the revision schedule from one session's first answers */
  function ratingFor(answers) {
    const recall = answers.filter((a) => a.skill === "recall" && !a.retry);
    if (!recall.length) return null;
    if (recall.some((a) => !a.correct)) return "Again";
    return recall.some((a) => a.assisted) || answers.some((a) => !a.correct && !a.retry) ? "Hard" : "Good";
  }
  const starsFor = (score, total, clean) => { const p = total ? score / total : 0; return p >= 0.95 && clean ? 3 : p >= 0.8 ? 2 : 1; };
  return { mastery, recallLabel, nodesOf, ratingFor, starsFor, LATER, PASS: 0.8 };
});

(function () {
  "use strict";
  if (typeof window === "undefined" || !window.R) return;
  const R = window.R, C = R.content, X = window.RecalroFormulaRules, esc = R.esc;
  let index = null, loading = null;
  const bundles = new Map();
  const now = () => new Date().toISOString();
  C.minutes.formula = 0;

  const Q = () => {
    const q = (R.state.formulaQuest = R.state.formulaQuest || {});
    q.nodes ||= {}; q.milestones ||= {}; q.records ||= {}; q.bookmarks ||= {}; q.daily ||= {};
    return q;
  };
  const getJSON = async (url) => { const r = await fetch(url, { cache: "no-cache", credentials: "same-origin" }); if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); };
  /* Resolves to the index, or null when this site has no formulas to offer. */
  function load() {
    if (index) return Promise.resolve(index);
    loading ||= R.library.load().then(async (lib) => {
      if (!lib.index.formulas) { loading = null; return null; }
      index = await getJSON(`${lib.base}formulas/index.json`);
      enable();
      return index;
    }).catch((e) => { loading = null; throw e; });
    return loading;
  }
  function bundle(pathId) {
    if (!bundles.has(pathId)) bundles.set(pathId, load().then(() => getJSON(`${R.library.index().mode === "preview" ? "/data/library-preview/" : "/data/library/"}formulas/${encodeURIComponent(pathId)}.json`)).then((b) => new Map(b.formulas.map((f) => [f.id, f]))).catch((e) => { bundles.delete(pathId); throw e; }));
    return bundles.get(pathId);
  }

  /* ---------- Evidence and progress ---------- */
  const cardKey = (id) => `lib-${id}.card`;
  const summary = (id) => index?.formulas[id] || null;
  let cache = { n: -1, last: null, by: null };
  function evidence(id) {
    const a = R.state.activity, last = a[a.length - 1]?.id;
    if (cache.n !== a.length || cache.last !== last) {
      const by = new Map();
      for (const x of a) if (x.t === "learn" && x.kind === "formula") { if (!by.has(x.formula)) by.set(x.formula, []); by.get(x.formula).push(x); }
      cache = { n: a.length, last, by };
    }
    return cache.by.get(id) || [];
  }
  function progress(id) {
    const s = summary(id), key = cardKey(id);
    return X.mastery({ evidence: evidence(id), skills: s?.skills || ["recall", "variables", "apply"], opened: !!Q().nodes[`${id}/learn`]?.opened, learned: !!Q().nodes[`${id}/learn`]?.at, card: R.state.cards[key] || null, retention: R.retention(key) });
  }
  const recall = (id) => X.recallLabel(progress(id), R.state.cards[cardKey(id)]);
  const STATES = {
    new: { label: "Not started", icon: "book" }, discovered: { label: "Discovered", icon: "eye" }, learning: { label: "Learning", icon: "bulb" },
    understood: { label: "Understood", icon: "check" }, practising: { label: "Practising", icon: "edit" }, retained: { label: "Retained", icon: "brain" },
    mastered: { label: "Mastered", icon: "award" }, revision: { label: "Needs revision", icon: "refresh" },
  };
  const ORDER = ["new", "discovered", "learning", "understood", "practising", "retained", "mastered"];
  const rank = (id) => ORDER.indexOf(progress(id).base);
  const paths = () => index?.paths || [];
  const path = (id) => paths().find((p) => p.id === id) || null;
  const pathFormulas = (p) => p.units.flatMap((u) => u.formulas);
  const allIds = () => Object.keys(index?.formulas || {});
  const nodeDone = (id) => { const n = Q().nodes[id]; return !!(n && (n.at || n.placed)); };
  function pathNodes(p) {
    const nodes = X.nodesOf(p);
    let open = true, current = null;
    nodes.forEach((n) => {
      const rec = Q().nodes[n.id] || null, done = nodeDone(n.id);
      let state = done ? (rec.placed && !rec.at ? "placed" : "done") : open ? "open" : "locked";
      if (n.formula && done && n.kind === "recall") { const m = progress(n.formula); if (m.state === "revision") state = "revise"; else if (m.state === "mastered") state = "mastered"; }
      // The milestone needs a real pass, not a placement.
      if (n.kind === "reward") state = Q().milestones[n.unit] ? "done" : Q().nodes[`${n.unit}/mastery`]?.at ? "open" : "locked";
      n.state = state; n.rec = rec;
      if (state === "open" && !current && !(n.optional)) { current = n; n.current = true; }
      if (!done && !n.optional && n.kind !== "reward") open = false;
    });
    return { nodes, current };
  }
  /* What stands between the student and a locked node: the first unfinished required one. */
  const blocker = (nodes, node) => (node.kind === "reward" ? nodes.find((n) => n.id === `${node.unit}/mastery`) : nodes.find((n) => !n.optional && n.kind !== "reward" && !nodeDone(n.id)));
  function group(ids) {
    const count = Object.fromEntries(Object.keys(STATES).map((k) => [k, 0]));
    let pct = 0, understood = 0, mastered = 0, revise = 0;
    ids.forEach((id) => { const m = progress(id); count[m.state]++; pct += m.pct; if (ORDER.indexOf(m.base) >= 3) understood++; if (m.state === "mastered") mastered++; if (m.state === "revision") revise++; });
    const total = ids.length || 1;
    const state = mastered === ids.length && ids.length ? "mastered" : revise ? "revision" : understood === ids.length ? "practising" : ids.some((id) => rank(id) > 0) ? "learning" : "new";
    return { total: ids.length, count, pct: Math.round(pct / total), understood, mastered, revise, state };
  }
  const due = () => allIds().filter((id) => R.isDue(cardKey(id))).sort((a, b) => R.state.cards[cardKey(a)].due.localeCompare(R.state.cards[cardKey(b)].due));
  /* Mistakes still open: the latest answer for that formula and skill was wrong. */
  function mistakes() {
    const out = [];
    allIds().forEach((id) => { const last = {}; evidence(id).forEach((a) => { if (!a.retry) last[a.skill] = a; }); Object.values(last).forEach((a) => { if (!a.correct) out.push({ formula: id, skill: a.skill, at: a.at }); }); });
    return out.sort((a, b) => b.at.localeCompare(a.at));
  }
  function weak() {
    return allIds().map((id) => { const r = evidence(id).filter((a) => !a.retry).slice(-8), errors = r.filter((a) => !a.correct).length, m = progress(id); return { id, name: summary(id).name, attempts: r.length, errors, state: m.state, at: m.lastAt }; })
      .filter((x) => x.attempts >= 2 && x.errors >= 1 && (x.errors / x.attempts >= 0.34 || x.state === "revision")).sort((a, b) => b.errors / b.attempts - a.errors / a.attempts);
  }
  const SKILL = { recall: "Recall", variables: "Variables", units: "Units", rearrange: "Rearranging", apply: "Applying" };

  function days() { return new Set(R.state.activity.filter((a) => a.t === "learn" && a.kind === "formula").map((a) => R.dayKey(a.at))); }
  function streak() {
    const d = days(), t = R.dayKey();
    let n = 0, day = d.has(t) ? new Date() : R.addDays(new Date(), -1);
    while (d.has(R.dayKey(day))) { n++; day = R.addDays(day, -1); }
    let best = 0, run = 0, prev = null;
    [...d].sort().forEach((k) => { run = prev && R.dayKey(R.addDays(new Date(`${prev}T12:00:00`), 1)) === k ? run + 1 : 1; best = Math.max(best, run); prev = k; });
    return { current: n, best, today: d.has(t) };
  }
  const formulaXP = (subject) => R.sum(R.state.activity.filter((a) => a.formula !== undefined && (!subject || a.libSubject === subject)), (a) => a.xp);
  function stats() {
    const all = group(allIds()), a = R.state.activity.filter((x) => x.t === "learn" && x.kind === "formula" && !x.retry);
    const by = (s) => group(allIds().filter((id) => summary(id).subject === s));
    return { all, answers: a.length, understood: all.understood, mastered: all.mastered, streak: streak(), by,
      built: a.filter((x) => x.built && x.correct && !x.assisted).length, rearranged: a.filter((x) => x.skill === "rearrange" && x.correct && !x.assisted).length,
      perfect: R.state.activity.filter((x) => x.t === "formula" && x.kind === "session" && x.clean && x.total >= 5 && x.score === x.total && ["revise", "review", "mastery", "daily"].includes(x.node)).length };
  }

  /* ---------- Recording ---------- */
  /* One answer. XP matches lessons: 10, 5 with help, 3 for a try. The same question again
     today, or more than four of one skill on one formula in a day, earns nothing. */
  function answer({ f, skill, item, correct, assisted, retry, built, session }, anchor) {
    const today = R.dayKey(), mine = evidence(f.id).filter((a) => R.dayKey(a.at) === today);
    const repeat = !!retry || mine.some((a) => a.item === item) || mine.filter((a) => a.skill === skill && a.xp).length >= 4;
    const xp = repeat ? 0 : correct ? (assisted ? 5 : C.xp.answerCorrect) : C.xp.answerWrong;
    return R.record({ t: "learn", kind: "formula", formula: f.id, skill, topic: `formula:${f.id}`, item, concepts: [`formula:${f.id}`], correct, assisted: !!assisted, repeat, xp, session, libSubject: summary(f.id)?.subject, ...(retry ? { retry: true } : {}), ...(built ? { built: true } : {}) }, anchor);
  }
  /* Finishing a session: node, revision schedule, first-time bonus, personal records. */
  function finish(s, { score, total, answers, clean, passed }) {
    const q = Q(), at = now(), rec = q.nodes[s.node], first = !!s.node && !rec?.at && passed;
    const stars = X.starsFor(score, total, clean);
    if (s.node && passed) q.nodes[s.node] = { ...(rec || {}), at, best: Math.max(rec?.best || 0, total ? Math.round((score / total) * 100) : 100), stars: Math.max(rec?.stars || 0, stars), tries: (rec?.tries || 0) + 1 };
    else if (s.node) q.nodes[s.node] = { ...(rec || {}), tries: (rec?.tries || 0) + 1 };
    if (s.kind === "placement" && passed) for (const id of s.places || []) if (!nodeDone(id)) q.nodes[id] = { ...(q.nodes[id] || {}), placed: at };
    if (s.kind === "daily") q.daily[R.dayKey()] = { score, total, at };
    // Introductions never start the schedule: there is nothing to retain until it has been recalled.
    if (s.kind !== "learn" && s.kind !== "sim") for (const id of new Set(answers.map((a) => a.formula))) {
      const rating = X.ratingFor(answers.filter((a) => a.formula === id)), key = cardKey(id), known = R.state.cards[key];
      if (rating && (!known || rating === "Again" || R.isDue(key))) R.scheduleItem(key, rating);
    }
    const records = [];
    const best = (key, value, label) => { if (value > (q.records[key]?.value || 0)) { if (q.records[key]) records.push(label); q.records[key] = { value, at }; } };
    let run = 0, longest = 0; answers.forEach((a) => { run = a.correct && !a.assisted ? run + 1 : 0; longest = Math.max(longest, run); });
    best("run", longest, `${longest} right in a row`);
    if (s.kind === "timed") best(`timed:${s.unit}`, score, `${score} in one timed round`);
    q.active = null;
    const result = R.record({ t: "formula", kind: "session", formula: s.formula || null, node: s.kind, path: s.path || null, unit: s.unit || null, score, total, clean, passed, xp: first && s.kind !== "placement" ? 10 : 0, libSubject: s.subject || null }, false);
    return { first, stars, records, result };
  }
  /* One reward per unit, and only after its mastery challenge has really been passed. */
  function claim(unitId, anchor) {
    const q = Q();
    if (q.milestones[unitId] || !q.nodes[`${unitId}/mastery`]?.at) return null;
    q.milestones[unitId] = { at: now() };
    R.state.gems += 15;
    return R.record({ t: "bonus", kind: "formula-milestone", unit: unitId, xp: 25 }, anchor);
  }

  /* ---------- Knowledge Vault and flashcards (shared ids, never duplicated) ---------- */
  const CAT = { formula: "formula", law: "law", principle: "law" };
  const inVault = (id) => R.state.savedVault.some((v) => v.id === `lib-${id}`);
  const inCards = (id) => R.state.customCards.some((c) => c.id === cardKey(id));
  function saveVault(id, anchor) {
    const f = summary(id);
    if (inVault(id)) return false;
    R.state.savedVault.push({ id: `lib-${id}`, title: f.name, category: CAT[f.category] || "formula", detail: `$${f.tex}$\n${f.what}`, subject: "", source: "library", topic: f.topic || null, formula: id });
    R.record({ t: "vault", xp: C.xp.vault, formulaSaved: id }, anchor);
    return true;
  }
  function saveCard(id) {
    const f = summary(id), p = path(f.path);
    if (inCards(id)) return false;
    let s = R.state.subjects.find((x) => x.librarySubject === f.subject);
    if (!s) { s = { id: `s-lib-${f.subject}`, name: p.subjectTitle, field: "Recalro lessons", librarySubject: f.subject, modules: [] }; R.state.subjects.push(s); }
    const mod = `formulas.${p.id}`;
    let m = s.modules.find((x) => x.libraryModule === mod);
    if (!m) { m = { id: `m-lib-formulas-${p.id}`, name: `${p.section} formulas`, libraryModule: mod }; s.modules.push(m); }
    R.state.customCards.push({ id: cardKey(id), subject: s.id, module: m.id, front: `Write the formula for ${f.cue}.`, back: `$${f.tex}$`, source: "library", formula: id });
    R.save(); R.emit("change");
    return true;
  }
  const toggleBookmark = (id) => { const b = Q().bookmarks; if (b[id]) delete b[id]; else b[id] = now(); R.save(); return !!b[id]; };

  /* ---------- Rewards: only offered when formulas are available ---------- */
  const A = (id, name, desc, icon, gems, target, value) => ({ id: `fq-${id}`, name, desc, icon, gems, target, metric: () => (index ? value(stats()) : 0) });
  const ACHIEVEMENTS = [
    A("first", "First Formula", "Understand your first formula: rebuild it and name its symbols without hints.", "sigma", 10, 1, (s) => s.understood),
    A("physics", "Physics Apprentice", "Understand 5 physics formulas.", "bolt", 20, 5, (s) => s.by("physics").understood),
    A("engineering", "Engineering Mind", "Understand 5 engineering formulas.", "settings", 20, 5, (s) => s.by("engineering").understood),
    A("algebra", "Algebra Explorer", "Rearrange 15 formulas without hints.", "scale", 20, 15, (s) => s.rearranged),
    A("architect", "Equation Architect", "Rebuild 25 formulas from memory.", "edit", 25, 25, (s) => s.built),
    A("perfect", "Perfect Recall", "Finish a revision or mastery session of 5 or more questions with no mistakes or hints.", "star", 25, 1, (s) => s.perfect),
    A("streak", "Seven-Day Formula Streak", "Practise formulas 7 days in a row.", "flame", 40, 7, (s) => s.streak.best),
    A("master", "Formula Master", "Master 10 formulas.", "award", 60, 10, (s) => s.mastered),
    A("mechanics", "Master of Mechanics", "Master every formula in the Mechanics path.", "trophy", 80, 1, () => { const p = path("mechanics"); return p && group(pathFormulas(p)).state === "mastered" ? 1 : 0; }),
  ];
  const WEEKLY = { id: "wk-formulas", title: "Rebuild 12 formulas from memory", icon: "sigma", target: 12, xp: 50, gems: 20, count: (a) => new Set(a.filter((x) => x.built && x.correct && !x.assisted && !x.retry).map((x) => x.formula + R.dayKey(x.at))).size };
  const DAILY = { id: "formula-recall", title: "Recall 3 formulas without hints", icon: "sigma", target: 3, xp: 15, route: "formulas/revision", when: () => !!index && Object.values(Q().nodes).some((n) => n.at), count: (a) => new Set(a.filter((x) => x.kind === "formula" && x.skill === "recall" && x.correct && !x.assisted && !x.retry).map((x) => x.formula)).size };
  /* A badge is only listed if the published formulas make it possible to earn. */
  const possible = { "fq-physics": () => allIds().filter((i) => summary(i).subject === "physics").length >= 5, "fq-engineering": () => allIds().filter((i) => summary(i).subject === "engineering").length >= 5, "fq-master": () => allIds().length >= 10, "fq-mechanics": () => !!path("mechanics") };
  function enable() {
    ACHIEVEMENTS.forEach((a) => { if (!C.achievements.some((x) => x.id === a.id) && (possible[a.id]?.() ?? true)) C.achievements.push(a); });
    if (!C.challenges.some((c) => c.id === WEEKLY.id)) C.challenges.push(WEEKLY);
    C.extraQuests = [...(C.extraQuests || []).filter((q) => q.id !== DAILY.id), DAILY];
    const study = R.NAV.find((g) => g.id === "study");
    if (study && !study.items.some((i) => i.route === "formulas")) { study.items.splice(2, 0, { route: "formulas", label: "Formula Quest", icon: "sigma", keywords: "formulas equations path mastery units rearrange physics maths engineering" }); R.refreshNav?.(); }
    R.emit("formulas-ready");
  }

  /* ---------- Suggestions used by Overview and Weak areas ---------- */
  function next() {
    if (!index) return null;
    const started = paths().map((p) => ({ p, ...pathNodes(p) })).filter((x) => x.current);
    const last = [...R.state.activity].reverse().find((a) => a.t === "formula" && a.path)?.path;
    return started.find((x) => x.p.id === last) || null;
  }
  function recommendations() {
    if (!index) return [];
    const d = due(), out = [];
    if (d.length) out.push({ icon: "sigma", tone: "teal", title: `${R.plural(d.length, "formula")} to recall`, body: `${d.slice(0, 2).map((id) => summary(id).name).join(" and ")}${d.length > 2 ? " and more" : ""}: recalling ${d.length === 1 ? "it" : "them"} now keeps ${d.length === 1 ? "it" : "them"} from fading.`, action: { label: "Revise formulas", route: "formulas/revision" }, reason: "From your formula revision schedule" });
    else { const n = next(); if (n) out.push({ icon: "sigma", tone: "teal", title: `Continue ${n.p.section}`, body: `Your next step is ${n.current.formula ? summary(n.current.formula).name : n.p.units[n.current.ui].title}.`, action: { label: "Open Formula Quest", route: `formulas/path/${n.p.id}` }, reason: "From your Formula Quest path" }); }
    return out;
  }
  /* A card other pages can drop in. Empty when there is nothing real to say. */
  const link = (id, label) => `<a href="#/app/formulas/formula/${encodeURIComponent(id)}">${esc(label || summary(id).name)}</a>`;

  /* Small sections for pages that already exist. Each returns "" when it has nothing real to show. */
  const to = (r) => `#/app/formulas${r ? `/${r}` : ""}`, ic = (n) => R.icon(n);
  const topicFormulas = (topic) => allIds().filter((id) => summary(id).topic === topic);
  const topicLink = (topic) => { const id = topicFormulas(topic)[0]; return id ? `<a class="btn btn-ghost" href="${to(`formula/${encodeURIComponent(id)}`)}">${ic("sigma")}<span>Practise the formula</span></a>` : ""; };
  const topicCard = (topic) => { const l = topicFormulas(topic); return l.length ? `<section class="card lx-card"><h2>Formulas from this lesson</h2><ul class="lx-list">${l.map((id) => `<li>${link(id)} <span class="muted small">${STATES[progress(id).state].label}</span></li>`).join("")}</ul></section>` : ""; };
  /* The way in from Overview and Learn: what it is for a newcomer, the real next step for everyone else. */
  function promoHTML() {
    if (!index) return "";
    const n = next(), d = due().length, all = group(allIds()), started = allIds().some((id) => rank(id) > 0);
    const f = started && n?.current.formula ? summary(n.current.formula) : null;
    const title = !started ? "Learn formulas you can rebuild, not just recognise" : d ? `${R.plural(d, "formula")} to revise` : n ? (f ? f.name : n.p.units[n.current.ui].title) : "Every path finished";
    const line = !started ? `${R.plural(all.total, "formula")} in ${paths().map((p) => p.section).join(", ").replace(/, ([^,]*)$/, " and $1")}. Short steps, on a path you can follow at your own pace.`
      : d ? `Recall ${d === 1 ? "it" : "them"} now, before ${d === 1 ? "it fades" : "they fade"}.` : n ? `Your next step in ${n.p.section}. ${all.understood} of ${all.total} formulas understood so far.` : "Keep your formulas fresh with a short revision.";
    const main = !started ? [to(""), "Start Formula Quest"] : d ? [to("revision"), "Revise now"] : n ? [to(`path/${n.p.id}`), "Continue"] : [to("revision"), "Open revision"];
    return `<section class="fq-promo" aria-labelledby="fqPromo"><div class="fq-promo-t"><p class="fq-promo-k">${ic("sigma")}Formula Quest</p><h2 id="fqPromo">${esc(title)}</h2><p>${esc(line)}</p>
      <div class="fq-promo-act"><a class="btn btn-lg" href="${main[0]}"><span>${main[1]}</span>${ic("arrow-right")}</a>${started ? `<a class="fq-promo-all" href="${to("")}">All paths</a>` : ""}</div></div>
      <svg class="fq-promo-art" viewBox="0 0 260 170" aria-hidden="true"><path class="l" d="M34 136C34 92 96 128 98 88S160 78 164 46"/><path class="l is-todo" d="M164 46C168 18 200 20 226 30"/>
        <g class="n"><rect x="12" y="118" width="44" height="44" rx="14"/><path d="m24 140 7 7 14-15"/></g><g class="n"><rect x="76" y="68" width="44" height="44" rx="14"/><path d="m88 90 7 7 14-15"/></g>
        <g class="n is-now"><rect x="138" y="20" width="52" height="52" rx="16"/><text x="164" y="54">F</text></g><g class="n is-next"><rect x="208" y="10" width="38" height="38" rx="12"/></g>
        <g class="q"><rect x="138" y="100" width="108" height="50" rx="14"/><text x="156" y="132">F = </text><rect class="gap" x="204" y="111" width="24" height="28" rx="6"/></g></svg></section>`;
  }
  function weakHTML() {
    const w = weak(); if (!w.length) return "";
    const open = mistakes();
    return `<h2 class="sub-h">Formulas</h2><div class="weak-list">${w.slice(0, 6).map((x) => { const sk = open.filter((m) => m.formula === x.id).map((m) => SKILL[m.skill].toLowerCase()); return `<article class="weak-item"><div class="weak-rank">${ic("sigma")}</div>
      <div class="weak-body"><div class="weak-top"><h3>${esc(x.name)}</h3>${R.ui.pill(x.errors / x.attempts >= 0.6 ? "High focus" : "Review", "orange")}</div><p>Missed ${x.errors} of your last ${x.attempts}${sk.length ? ` · still to fix: ${sk.join(", ")}` : ""}</p>${R.ui.progress((x.errors / x.attempts) * 100, { tone: "orange", label: "Error rate" })}</div>
      <div class="weak-actions"><a class="btn btn-primary btn-sm" href="${to(`formula/${encodeURIComponent(x.id)}`)}">${ic("sigma")}<span>Practise</span></a></div></article>`; }).join("")}</div>`;
  }
  function memoryHTML() {
    const l = allIds().filter((id) => R.state.cards[cardKey(id)]).map((id) => ({ id, r: R.retention(cardKey(id)), l: recall(id) })).sort((a, b) => a.r - b.r);
    return l.length ? R.ui.card(`<ul class="mini-list">${l.slice(0, 6).map((x) => `<li><span>${link(x.id)}</span><b class="${x.r < 0.6 ? "bad" : ""}">${x.l.label} · ${R.pct(x.r * 100)}</b></li>`).join("")}</ul>${R.ui.link(due().length ? `Revise ${R.plural(due().length, "due formula")}` : "Formula revision", "formulas/revision", { size: "block", tone: "soft", icon: "refresh" })}`, { title: "Formulas you're remembering", icon: "sigma", cls: "span-6", sub: "Estimated recall now" }) : "";
  }
  const queueHTML = () => { if (!index || !allIds().some((id) => R.state.cards[cardKey(id)])) return ""; const n = due().length; return `<a class="queue-card q-due ${n ? "" : "is-empty"}" href="${to("revision")}"><span class="q-ic">${ic("sigma")}</span><div><b>${n}</b><span>${n === 1 ? "Formula" : "Formulas"} due</span><small>Rebuild them from memory</small></div>${n ? R.icon("arrow-right", "q-go") : R.ui.pill("Clear", "teal", "check")}</a>`; };
  const tiersHTML = () => { const by = [...new Set(paths().map((p) => p.subject))].map((s) => ({ name: paths().find((p) => p.subject === s).subjectTitle, xp: formulaXP(s) })).filter((x) => x.xp).sort((a, b) => b.xp - a.xp); return by.length ? R.ui.card(`<div class="circle-members">${by.map((x) => `<div class="circle-member"><b>${esc(x.name)}</b><strong>${R.fmt(x.xp)} XP</strong></div>`).join("")}</div>`, { title: "Formula XP by subject", icon: "sigma" }) : ""; };

  R.formulas = { topicLink, topicCard, promoHTML, weakHTML, memoryHTML, queueHTML, tiersHTML, load, bundle, ready: () => !!index, index: () => index, paths, path, pathFormulas, pathNodes, blocker, nodeDone, summary, evidence, progress, recall, group, rank, due, mistakes, weak, stats, streak, formulaXP, answer, finish, claim, saveVault, saveCard, inVault, inCards, bookmarked: (id) => !!Q().bookmarks[id], toggleBookmark, cardKey, state: Q, STATES, SKILL, next, recommendations, link, rules: X };

  /* ---------- Page: loads the rest of Formula Quest on first use ---------- */
  let ui = null;
  const script = (src) => new Promise((ok, bad) => { const s = document.createElement("script"); s.src = src; s.async = false; /* downloads together, runs in order: the quiz needs the maths */ s.onload = ok; s.onerror = () => { s.remove(); bad(new Error(`Could not load ${src}`)); }; document.head.append(s); });
  const ensureUI = () => (ui ||= Promise.all(["app/formula-math.js", "app/formula-quiz.js", "app/formula-sim.js", "app/formula-editor.js"].map(script)).then(() => script("app/formulas-ui.js")).catch((e) => { ui = null; throw e; }));
  R.page("formulas", {
    title: "Formula Quest",
    crumb: (ctx) => { const [a, b] = ctx.sub; return a === "path" ? path(b)?.section || null : a === "formula" ? summary(b)?.name || null : a === "revision" ? "Revision" : a === "session" ? "Challenge" : null; },
    leave: (ctx) => R.formulas.leave?.(ctx) ?? true,
    render(view, ctx) {
      let off = null, dead = false;
      const go = () => { if (!dead && view.isConnected) off = R.formulas.render(view, ctx) || null; };
      if (index && R.formulas.render) { go(); return () => { dead = true; off?.(); }; }
      view.innerHTML = `<div class="fq-wait" role="status"><span class="sr-only">Loading Formula Quest</span><i></i><i></i><i></i></div>`;
      Promise.all([load(), ensureUI()]).then(([ix]) => {
        if (dead || !view.isConnected) return;
        if (!ix) { view.innerHTML = R.ui.empty({ icon: "sigma", title: "Formula Quest isn't open yet", body: "Its formulas are still being checked by an academic. Until then, you can learn any formula in Learn or keep your own in the Knowledge Vault.", action: R.ui.link("Go to Learn", "learn") }); return; }
        go();
      }).catch(() => { if (!dead && view.isConnected) { view.innerHTML = R.ui.empty({ icon: "info", title: "Formula Quest couldn't load", body: "Check your connection and try again. Your progress is safe.", action: R.ui.btn("Try again", { attrs: "data-fq-reload" }) }); view.querySelector("[data-fq-reload]").onclick = () => R.renderRoute(); } });
      return () => { dead = true; off?.(); };
    },
  });
  R.on("formulas-ready", () => R.$$("[data-fq-slot]").forEach((el) => { el.innerHTML = promoHTML(); }));
  // Learn what this site offers once the library is there; never fetch it just for this.
  R.on("library-ready", () => { load().catch(() => {}); });
  // Someone who already practises formulas should see them wherever they land first.
  const SHOWS = ["weakness", "memory", "review", "vault", "leaderboards"];
  R.on("route", () => { if (index || loading || !R.state.formulaQuest || !Object.keys(Q().nodes).length) return; load().then((ix) => { if (ix && SHOWS.includes(R.currentRoute()?.page)) R.refresh(); }).catch(() => {}); });
})();
