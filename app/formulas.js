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
  let index = null, loading = null, full = null;
  const bundles = new Map();
  const now = () => new Date().toISOString();
  C.minutes.formula = 0;

  const Q = () => {
    const q = (R.state.formulaQuest = R.state.formulaQuest || {});
    q.nodes ||= {}; q.milestones ||= {}; q.records ||= {}; q.bookmarks ||= {}; q.daily ||= {};
    return q;
  };
  const getJSON = async (url) => { const r = await fetch(url, { cache: "no-cache", credentials: "same-origin" }); if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); };
  /* ---------- Switched-off formulas ----------
     data/formulas-off.json lists formulas taken down after release. They leave every screen
     and every new challenge; the student's own records of them are kept. */
  let off = { all: false, ids: new Set() }, offAt = 0;
  const OFF_KEY = "recalro-formulas-off";
  const setOff = (j) => { off = { all: j?.all === true, ids: new Set((j?.off || []).map((x) => (typeof x === "string" ? x : x?.id)).filter(Boolean)) }; };
  async function readOff() {
    offAt = Date.now();
    try {
      const j = await getJSON("/data/formulas-off.json"); setOff(j);
      try { localStorage.setItem(OFF_KEY, JSON.stringify(j)); } catch { /* private mode */ }
    } catch { try { setOff(JSON.parse(localStorage.getItem(OFF_KEY) || "null")); } catch { /* nothing known */ } } // the last list this device saw
  }
  const live = (id) => !off.ids.has(id), closed = () => off.all;
  function without(ix) {
    if (!off.ids.size) return ix;
    const list = Object.values(ix.formulas).filter((f) => live(f.id)).map((f) => ({ ...f, related: (f.related || []).filter(live) }));
    return { ...ix, formulas: Object.fromEntries(list.map((f) => [f.id, f])), pastq: Object.fromEntries(Object.entries(ix.pastq || {}).map(([k, ids]) => [k, ids.filter(live)]).filter(([, ids]) => ids.length)),
      paths: ix.paths.map((p) => ({ ...p, units: p.units.map((u) => ({ ...u, formulas: u.formulas.filter(live), sim: u.sim && live(u.sim) ? u.sim : null })).filter((u) => u.formulas.length) })).filter((p) => p.units.length) };
  }
  /* Tabs stay open for days, so look again now and then. Never in the middle of a challenge or an exam. */
  const busy = () => { const r = R.currentRoute?.(); return r?.page === "formulas" && (r.sub?.[0] === "session" || (r.sub?.[0] === "exam" && r.sub?.[1] === "run")); };
  let applied = "";
  const offSign = () => JSON.stringify([off.all, [...off.ids].sort()]);
  async function checkOff() {
    if (!full || busy()) return;
    if (Date.now() - offAt > 60e3) await readOff();
    if (busy() || offSign() === applied) return;
    applied = offSign(); bundles.clear();
    index = off.all ? null : without(full);
    if (index) enable(); else { const s = R.NAV.find((g) => g.id === "study"); if (s) { s.items = s.items.filter((i) => i.route !== "formulas"); R.refreshNav?.(); } R.emit("formulas-ready"); }
    if (R.currentRoute?.()?.page === "formulas") R.renderRoute();
  }
  document.addEventListener("visibilitychange", () => { if (!document.hidden) checkOff(); });
  /* Resolves to the index, or null when this site has no formulas to offer. */
  function load() {
    if (index) return Promise.resolve(index);
    loading ||= R.library.load().then(async (lib) => {
      if (!lib.index.formulas) { loading = null; return null; }
      const [ix] = await Promise.all([getJSON(`${lib.base}formulas/index.json`), readOff()]);
      full = ix;
      if (off.all) { loading = null; return null; }
      index = without(full);
      enable();
      return index;
    }).catch((e) => { loading = null; throw e; });
    return loading;
  }
  function bundle(pathId) {
    if (!bundles.has(pathId)) bundles.set(pathId, load().then(() => getJSON(`${R.formulas.base()}formulas/${encodeURIComponent(pathId)}.json`)).then((b) => new Map(b.formulas.filter((f) => live(f.id)).map((f) => [f.id, { ...f, related: (f.related || []).filter(live) }]))).catch((e) => { bundles.delete(pathId); throw e; }));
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
  function answer({ f, skill, item, correct, assisted, retry, built, session, id }, anchor) {
    // A fixed id means a refresh, a retry or a second device can never record or reward the same answer twice.
    if (id && R.state.activity.some((a) => a.id === id)) return { xp: 0, items: [{ xp: 0 }], quests: [], achievements: [] };
    const today = R.dayKey(), mine = evidence(f.id).filter((a) => R.dayKey(a.at) === today);
    const repeat = !!retry || mine.some((a) => a.item === item) || mine.filter((a) => a.skill === skill && a.xp).length >= 4;
    const xp = repeat ? 0 : correct ? (assisted ? 5 : C.xp.answerCorrect) : C.xp.answerWrong;
    return R.record({ ...(id ? { id } : {}), t: "learn", kind: "formula", formula: f.id, skill, topic: `formula:${f.id}`, item, concepts: [`formula:${f.id}`], correct, assisted: !!assisted, repeat, xp, session, libSubject: summary(f.id)?.subject, ...(retry ? { retry: true } : {}), ...(built ? { built: true } : {}) }, anchor);
  }
  /* Update the revision schedule from a set of first answers. */
  function schedule(answers) {
    for (const id of new Set(answers.map((a) => a.formula))) {
      const rating = X.ratingFor(answers.filter((a) => a.formula === id)), key = cardKey(id), known = R.state.cards[key];
      if (rating && (!known || rating === "Again" || R.isDue(key))) R.scheduleItem(key, rating);
    }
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
    if (s.kind !== "learn" && s.kind !== "sim") schedule(answers);
    const records = [];
    const best = (key, value, label) => { if (value > (q.records[key]?.value || 0)) { if (q.records[key]) records.push(label); q.records[key] = { value, at }; } };
    let run = 0, longest = 0; answers.forEach((a) => { run = a.correct && !a.assisted ? run + 1 : 0; longest = Math.max(longest, run); });
    best("run", longest, `${longest} right in a row`);
    if (s.kind === "timed") best(`timed:${s.unit}`, score, `${score} in one timed round`);
    q.active = null;
    const result = R.record({ ...(s.id ? { id: `${s.id}:end` } : {}), t: "formula", kind: "session", formula: s.formula || null, node: s.kind, path: s.path || null, unit: s.unit || null, score, total, clean, passed, xp: first && s.kind !== "placement" ? 10 : 0, libSubject: s.subject || null }, false);
    return { first, stars, records, result };
  }
  /* One reward per unit, and only after its mastery challenge has really been passed. */
  function claim(unitId, anchor) {
    const q = Q();
    if (q.milestones[unitId] || !q.nodes[`${unitId}/mastery`]?.at) return null;
    q.milestones[unitId] = { at: now() };
    R.state.gems += 15;
    return R.record({ id: `fq-milestone:${unitId}`, t: "bonus", kind: "formula-milestone", unit: unitId, xp: 25 }, anchor);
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
    A("chemistry", "Chemistry Catalyst", "Understand 5 chemistry formulas.", "sparkles", 20, 5, (s) => s.by("chemistry").understood),
    A("maths", "Mathematical Mind", "Understand 5 mathematics formulas.", "chart", 20, 5, (s) => s.by("mathematics").understood),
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
  const possible = { "fq-physics": () => allIds().filter((i) => summary(i).subject === "physics").length >= 5, "fq-engineering": () => allIds().filter((i) => summary(i).subject === "engineering").length >= 5, "fq-chemistry": () => allIds().filter((i) => summary(i).subject === "chemistry").length >= 5, "fq-maths": () => allIds().filter((i) => summary(i).subject === "mathematics").length >= 5, "fq-master": () => allIds().length >= 10, "fq-mechanics": () => !!path("mechanics") };
  /* Copies saved to the vault or as flashcards follow the formula when its wording is corrected. */
  function freshen() {
    let n = 0;
    const set = (o, k, v) => { if (o[k] !== v) { o[k] = v; n++; } };
    for (const v of R.state.savedVault) { const f = v.source === "library" && v.formula && summary(v.formula); if (f) { set(v, "title", f.name); set(v, "detail", `$${f.tex}$\n${f.what}`); } }
    for (const c of R.state.customCards) { const f = c.source === "library" && c.formula && summary(c.formula); if (f) { set(c, "front", `Write the formula for ${f.cue}.`); set(c, "back", `$${f.tex}$`); } }
    if (n) R.save();
  }
  /* Beta: at least one formula here has been checked by AI but not yet by an academic. */
  const beta = () => !!index && Object.values(index.formulas).some((f) => f.review?.state === "beta");
  const betaTag = () => (beta() ? ' <span class="fq-tag">Beta</span>' : "");
  function enable() {
    applied = offSign(); freshen();
    ACHIEVEMENTS.forEach((a) => { if (!C.achievements.some((x) => x.id === a.id) && (possible[a.id]?.() ?? true)) C.achievements.push(a); });
    if (!C.challenges.some((c) => c.id === WEEKLY.id)) C.challenges.push(WEEKLY);
    C.extraQuests = [...(C.extraQuests || []).filter((q) => q.id !== DAILY.id), DAILY];
    const study = R.NAV.find((g) => g.id === "study");
    if (study && !study.items.some((i) => i.route === "formulas")) { study.items.splice(2, 0, { route: "formulas", label: "Formula Quest", tag: beta() ? "Beta" : "", icon: "sigma", keywords: "formulas equations path mastery units rearrange physics maths engineering chemistry" }); R.refreshNav?.(); }
    R.emit("formulas-ready");
  }

  /* ---------- Readiness and analytics: recorded answers only ---------- */
  const SPLIT = { recall: ["recall", "variables", "units"], calc: ["rearrange", "apply"] };
  const firstTries = (list, kind) => list.filter((a) => !a.retry && !a.assisted && (!kind || SPLIT[kind].includes(a.skill)));
  /* Four parts, each averaged over every formula in the scope. A formula with no answers
     scores zero, so part of a topic can never look like all of it. */
  function readiness(ids) {
    const share = (l) => (l.length ? (l.filter((a) => a.correct).length / l.length) * Math.min(1, l.length / 3) : 0);
    const rows = ids.map((id) => { const e = firstTries(evidence(id)).slice(-20), m = progress(id); return { id, n: e.length, recall: share(firstTries(e, "recall")), application: share(firstTries(e, "calc")), retention: m.later ? R.retention(cardKey(id)) ?? 0 : 0, mastery: m.state === "mastered" ? 1 : 0 }; });
    const avg = (k) => (rows.length ? R.sum(rows, (r) => r[k]) / rows.length : 0), part = { recall: avg("recall"), application: avg("application"), retention: avg("retention"), mastery: avg("mastery") };
    const tried = rows.filter((r) => r.n).length, answers = R.sum(rows, (r) => r.n);
    return { score: Math.round(100 * (0.35 * part.recall + 0.35 * part.application + 0.2 * part.retention + 0.1 * part.mastery)), parts: Object.fromEntries(Object.entries(part).map(([k, v]) => [k, Math.round(v * 100)])), total: ids.length, tried, answers, enough: answers >= 5, rows };
  }
  function analytics() {
    const known = new Set(allIds()), all = R.state.activity.filter((a) => a.t === "learn" && a.kind === "formula" && known.has(a.formula)), solo = firstTries(all), count = { discovered: 0, learning: 0, understood: 0, mastered: 0, due: due().length };
    known.forEach((id) => { const m = progress(id), b = m.state === "mastered" ? "mastered" : ORDER.indexOf(m.base) >= 3 ? "understood" : m.base; if (b in count) count[b]++; });
    const acc = (l) => ({ n: l.length, ok: l.filter((a) => a.correct).length, pct: l.length ? Math.round((l.filter((a) => a.correct).length / l.length) * 100) : null });
    const subjects = [...new Map(paths().map((p) => [p.subject, p.subjectTitle]))].map(([id, title]) => ({ id, title, ...acc(solo.filter((a) => summary(a.formula).subject === id)) })).filter((s) => s.n).sort((a, b) => b.pct - a.pct);
    const rated = subjects.filter((s) => s.n >= 8), per = {}; all.forEach((a) => { const k = R.dayKey(a.at); per[k] = (per[k] || 0) + 1; });
    const at = (n) => R.addDays(new Date(), -n), weeks = Array.from({ length: 8 }, (_, i) => { const from = R.dayKey(at((7 - i) * 7 + 6)), to = R.dayKey(at((7 - i) * 7)); return { day: at((7 - i) * 7 + 6), ...acc(solo.filter((a) => { const k = R.dayKey(a.at); return k >= from && k <= to; })) }; });
    return { count, answers: all.length, recall: acc(firstTries(all, "recall")), calc: acc(firstTries(all, "calc")), subjects, strongest: rated.length > 1 ? rated[0] : null, weakest: rated.length > 1 ? rated[rated.length - 1] : null, streak: streak(), days: Array.from({ length: 28 }, (_, i) => ({ day: at(27 - i), n: per[R.dayKey(at(27 - i))] || 0 })), weeks };
  }

  /* ---------- Which paths suit this student ---------- */
  /* Signup answers, weak formulas and unfinished work decide the order. Nothing is hidden:
     one suggestion always comes from outside the student's own field. */
  function suggest(n = 3) {
    if (!index) return [];
    const o = R.state.profile?.onboarding || {}, details = Object.values(o.details || {}).flat().join(" ").toLowerCase(), likes = [...(o.interests || []), ...(o.goals || [])].join(" ").toLowerCase();
    const early = /secondary/.test(o.path || "") || /\b(100|200) level|year [12]\b|\b(ss|jss|shs|jhs) ?\d|grade (8|9|1[0-2])/.test(details), late = /postgraduate|professional/.test(o.path || "") || /[3-6]00 level|year [3-5]/.test(details);
    const poor = new Set([...weak().map((w) => w.id), ...mistakes().map((m) => m.formula)]);
    const list = paths().map((p, i) => {
      const ids = pathFormulas(p), started = ids.some((id) => rank(id) > 0), { current } = pathNodes(p), bad = ids.filter((id) => poor.has(id)).length, field = (p.for || []).find((w) => details.includes(w)), like = (p.for || []).find((w) => likes.includes(w));
      let score = -i / 100, why = "";
      if (field) { score += details.includes(p.subject) ? 4 : 3; why = "Fits what you're studying"; } if (like) { score += 2; why ||= "Matches your interests"; }
      if ((early && p.level === 1) || (late && p.level === 3)) { score += 1; if (score > 0) why ||= "Right for your level"; } if (early && p.level === 3) score -= 2;
      if (started && current) { score += 4; why = "You've started this"; } if (bad) { score += 3; why = `${bad} to strengthen here`; }
      if (!current) score -= 6;
      return { p, score, why, own: !!(field || like || started) };
    }).sort((a, b) => b.score - a.score);
    const top = list.filter((x) => x.why && x.score > 0).slice(0, n);
    if (top.length === n && top.every((x) => x.own)) { const other = list.find((x) => !x.own && !top.includes(x) && x.p.level === 1 && !top.some((y) => y.p.subject === x.p.subject)); if (other) top[n - 1] = { ...other, why: "Something different" }; }
    return top;
  }

  /* ---------- Past questions: a wrong calculation leads to its formula ---------- */
  const forPastq = (course, concept) => (index?.pastq?.[`${course}:${concept}`] || []).filter(summary);
  function pastqHTML(course, concept) {
    return forPastq(course, concept).slice(0, 2).map((id) => { const u = (x) => `${to(`formula/${encodeURIComponent(id)}`)}?from=pastq${x}`; return `<div class="fq-fix"><p>${ic("sigma")}<span>This uses <b>${esc(summary(id).name)}</b></span></p><div class="fq-fix-act"><a class="btn btn-soft btn-sm" data-fq-from href="${u("")}">Learn this formula</a><a class="btn btn-ghost btn-sm" data-fq-from href="${u("&do=calc")}">Practise this calculation</a><a class="btn btn-ghost btn-sm" data-fq-from href="${u("&at=symbols")}">Understand the variables</a><a class="btn btn-ghost btn-sm" data-fq-from href="${u("&at=worked")}">Review a worked example</a></div></div>`; }).join("");
  }
  // Remember where the student came from, so Formula Quest can offer the way back.
  document.addEventListener("click", (e) => { if (e.target.closest?.("[data-fq-from]")) try { sessionStorage.setItem("fq-return", location.hash); } catch { /* private mode: no way back is offered */ } }, true);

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
    return `<section class="fq-promo" aria-labelledby="fqPromo"><div class="fq-promo-t"><p class="fq-promo-k">${ic("sigma")}Formula Quest${betaTag()}</p><h2 id="fqPromo">${esc(title)}</h2><p>${esc(line)}</p>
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
  /* Ways in from Quick Practice and the Exam Simulator. */
  const slots = {
    promo: () => promoHTML(),
    practice: () => (!index ? "" : `<section class="fq-way" aria-labelledby="fqWayP"><div><h2 id="fqWayP">${ic("sigma")}Practise formulas</h2><p>Rebuild them, rearrange them and use them with numbers.</p></div><div class="fq-way-act"><a class="btn btn-soft" href="${to("practice")}">Surprise me</a><a class="btn btn-ghost" href="${to("practice?mode=calc")}">Calculations</a>${weak().length ? `<a class="btn btn-ghost" href="${to("practice?mode=weak")}">Weak formulas</a>` : ""}${mistakes().length ? `<a class="btn btn-ghost" href="${to("practice?mode=missed")}">Missed last time</a>` : ""}${due().length ? `<a class="btn btn-ghost" href="${to("practice?mode=due")}">${due().length} due now</a>` : ""}</div></section>`),
    exam: () => { if (!index) return ""; const x = Q().exam, on = x && !x.done; return `<section class="fq-way" aria-labelledby="fqWayE"><div><h2 id="fqWayE">${ic("sigma")}Formula exam</h2><p>${on ? `Your exam on ${esc(x.label)} is still open.` : "Choose topics and difficulty, timed or untimed."}</p></div><div class="fq-way-act"><a class="btn btn-soft" href="${to(on ? "exam/run" : "exam")}">${on ? "Continue the exam" : "Set up a formula exam"}</a></div></section>`; },
  };
  const slotHTML = (k) => `<div class="fq-slot" data-fq-slot="${k}">${slots[k]()}</div>`;
  /* Readiness for formulas: every topic, or one of them. */
  function readinessView(view, key, actions) {
    const p = path(key.split(":")[1] || ""), ids = p ? pathFormulas(p) : allIds(), r = readiness(ids), PART = [["recall", "Recall", "Rebuilding formulas and knowing their symbols and units"], ["application", "Application", "Rearranging and solving with numbers"], ["retention", "Retention", "Still remembered on a later day"], ["mastery", "Mastery", "Every skill shown twice, over more than one day"]];
    const low = r.rows.filter((x) => x.n && (x.recall < 0.7 || x.application < 0.7)).sort((a, b) => a.recall + a.application - b.recall - b.application).slice(0, 4);
    view.innerHTML = `${R.ui.header({ eyebrow: "Insights", title: "Exam readiness", desc: "Worked out from your answers. It is not a prediction of your result.", actions })}<div class="grid-12">
      ${R.ui.card(`<div class="readiness">${R.ui.ring(r.score, { size: 180, stroke: 14, label: `${r.score}%`, sub: "estimated", aria: `Estimated formula readiness ${r.score}%` })}<h2>${esc(p ? `${p.section} formulas` : "All formulas")}</h2><p>${r.tried} of ${R.plural(r.total, "formula")} answered on.</p>${r.enough ? "" : `<p class="note-warn">${ic("info")}Limited data: answer at least 5 questions without hints for a meaningful estimate.</p>`}</div>`, { cls: "span-5" })}
      ${R.ui.card(`${R.chart.hbars(PART.map(([k, label, sub]) => ({ label, value: r.parts[k], sub })))}<p class="chart-note">Recall 35%, application 35%, retention 20%, mastery 10%. Formulas you haven't answered on count as zero.</p>`, { title: "What it's made of", icon: "gauge", cls: "span-7" })}
      ${R.ui.card(`<ul class="lx-units-mini">${(p ? [p] : paths()).map((x) => { const y = p ? r : readiness(pathFormulas(x)); return `<li><span><a href="${to(`path/${x.id}`)}">${esc(x.section)}</a> <small class="muted">${y.tried} of ${y.total}</small></span>${R.ui.progress(y.score, { label: `${x.section}: ${y.score}%` })}</li>`; }).join("")}</ul>`, { title: "Coverage by topic", icon: "map", cls: "span-6" })}
      ${R.ui.card(`<ul class="lx-recs">${low.map((x) => `<li><span class="rec-icon">${ic("target")}</span><div><b>${esc(summary(x.id).name)}</b><small>${x.recall < x.application ? "Rebuild it from memory" : "Practise using it"}</small></div><a class="btn btn-soft btn-sm" href="${to(`formula/${encodeURIComponent(x.id)}`)}">Open</a></li>`).join("")}<li><span class="rec-icon">${ic("clipboard")}</span><div><b>Sit a formula exam</b><small>No hints until you submit</small></div><a class="btn btn-soft btn-sm" href="${to(`exam${p ? `?path=${p.id}` : ""}`)}">Set up</a></li></ul>`, { title: "What to do next", icon: "flag", cls: "span-6" })}</div>`;
    view.querySelector("#rdSubject")?.addEventListener("change", (e) => R.go(`readiness?subject=${encodeURIComponent(e.target.value)}`));
  }
  const readinessOptions = (sel) => (index ? `<optgroup label="Formulas"><option value="formulas" ${sel === "formulas" ? "selected" : ""}>All formulas</option>${paths().map((p) => `<option value="formulas:${p.id}" ${sel === `formulas:${p.id}` ? "selected" : ""}>${esc(p.section)}</option>`).join("")}</optgroup>` : "");
  function analyticsHTML() {
    if (!index) return ""; const a = analytics(); if (!a.answers) return "";
    return R.ui.card(`<ul class="mini-list"><li><span>Understood or mastered</span><b>${a.count.understood + a.count.mastered} of ${allIds().length}</b></li><li><span>Recall, first try</span><b>${a.recall.pct == null ? "No answers yet" : `${a.recall.pct}%`}</b></li><li><span>Calculations, first try</span><b>${a.calc.pct == null ? "No answers yet" : `${a.calc.pct}%`}</b></li></ul>${R.ui.link("Formula progress", "formulas/progress", { size: "block", tone: "soft" })}`, { title: "Formulas", icon: "sigma", cls: "span-6" });
  }
  const queueHTML = () => { if (!index || !allIds().some((id) => R.state.cards[cardKey(id)])) return ""; const n = due().length; return `<a class="queue-card q-due ${n ? "" : "is-empty"}" href="${to("revision")}"><span class="q-ic">${ic("sigma")}</span><div><b>${n}</b><span>${n === 1 ? "Formula" : "Formulas"} due</span><small>Rebuild them from memory</small></div>${n ? R.icon("arrow-right", "q-go") : R.ui.pill("Clear", "teal", "check")}</a>`; };
  const tiersHTML = () => { const by = [...new Set(paths().map((p) => p.subject))].map((s) => ({ name: paths().find((p) => p.subject === s).subjectTitle, xp: formulaXP(s) })).filter((x) => x.xp).sort((a, b) => b.xp - a.xp); return by.length ? R.ui.card(`<div class="circle-members">${by.map((x) => `<div class="circle-member"><b>${esc(x.name)}</b><strong>${R.fmt(x.xp)} XP</strong></div>`).join("")}</div>`, { title: "Formula XP by subject", icon: "sigma" }) : ""; };

  R.formulas = { beta, betaTag, checkOff, isOff: (id) => off.all || !live(id), readiness, analytics, suggest, schedule, forPastq, pastqHTML, slotHTML, readinessView, readinessOptions, analyticsHTML, base: () => `${R.library.index().mode === "preview" ? "/data/library-preview/" : "/data/library/"}`, topicLink, topicCard, promoHTML, weakHTML, memoryHTML, queueHTML, tiersHTML, load, bundle, ready: () => !!index, index: () => index, paths, path, pathFormulas, pathNodes, blocker, nodeDone, summary, evidence, progress, recall, group, rank, due, mistakes, weak, stats, streak, formulaXP, answer, finish, claim, saveVault, saveCard, inVault, inCards, bookmarked: (id) => !!Q().bookmarks[id], toggleBookmark, cardKey, state: Q, STATES, SKILL, next, recommendations, link, rules: X };

  /* ---------- Page: loads the rest of Formula Quest on first use ---------- */
  let ui = null;
  const script = (src) => new Promise((ok, bad) => { const s = document.createElement("script"); s.src = src; s.async = false; /* downloads together, runs in order: the quiz needs the maths */ s.onload = ok; s.onerror = () => { s.remove(); bad(new Error(`Could not load ${src}`)); }; document.head.append(s); });
  const ensureUI = () => (ui ||= Promise.all(["app/formula-math.js", "app/formula-quiz.js", "app/formula-sim.js", "app/formula-editor.js"].map(script)).then(() => script("app/formulas-ui.js")).catch((e) => { ui = null; throw e; }));
  R.formulas.ensureUI = () => Promise.all([load(), ensureUI()]);
  R.page("formulas", {
    title: "Formula Quest",
    crumb: (ctx) => { const [a, b] = ctx.sub; return a === "path" ? path(b)?.section || null : a === "formula" ? summary(b)?.name || null : a === "revision" ? "Revision" : a === "book" ? "Formula Book" : a === "practice" ? "Practice" : a === "exam" ? "Exam" : a === "progress" ? "Progress" : a === "session" ? "Challenge" : null; },
    leave: (ctx) => { R.formulas.examLeave?.(ctx); return R.formulas.leave?.(ctx) ?? true; },
    render(view, ctx) {
      let off = null, dead = false;
      const go = () => { if (!dead && view.isConnected) off = R.formulas.render(view, ctx) || null; };
      checkOff().catch(() => {});
      if (index && R.formulas.render) { go(); return () => { dead = true; off?.(); }; }
      view.innerHTML = `<div class="fq-wait" role="status"><span class="sr-only">Loading Formula Quest</span><i></i><i></i><i></i></div>`;
      Promise.all([load(), ensureUI()]).then(([ix]) => {
        if (dead || !view.isConnected) return;
        if (!ix) { view.innerHTML = R.ui.empty({ icon: "sigma", title: closed() ? "Formula Quest is closed for corrections" : "Formula Quest isn't open yet", body: closed() ? "We're fixing something and will open it again soon. Your progress is kept." : "Until then, you can learn any formula in Learn or keep your own in the Knowledge Vault.", action: R.ui.link("Go to Learn", "learn") }); return; }
        go();
      }).catch(() => { if (!dead && view.isConnected) { view.innerHTML = R.ui.empty({ icon: "info", title: "Formula Quest couldn't load", body: "Check your connection and try again. Your progress is safe.", action: R.ui.btn("Try again", { attrs: "data-fq-reload" }) }); view.querySelector("[data-fq-reload]").onclick = () => R.renderRoute(); } });
      return () => { dead = true; off?.(); };
    },
  });
  R.on("formulas-ready", () => R.$$("[data-fq-slot]").forEach((el) => { el.innerHTML = slots[el.dataset.fqSlot || "promo"](); }));
  // Learn what this site offers once the library is there; never fetch it just for this.
  R.on("library-ready", () => { load().catch(() => {}); });
  // Someone who already practises formulas should see them wherever they land first.
  const SHOWS = ["weakness", "memory", "review", "vault", "leaderboards"];
  R.on("route", () => { if (index || loading || !R.state.formulaQuest || !Object.keys(Q().nodes).length) return; load().then((ix) => { if (ix && SHOWS.includes(R.currentRoute()?.page)) R.refresh(); }).catch(() => {}); });
})();
