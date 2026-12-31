/* ==========================================================================
   Recalro Academic Library: on-demand loader + learning search.

   Content is built by tools/library/build.mjs into
     /data/library/          published (academically reviewed) content only
     /data/library-preview/  includes unreviewed AI drafts; local development only
   The browser only ever tries the preview on localhost, so drafts are never shown
   on a deployed site (and the preview folder is gitignored).

   Search is a small, dependency-free BM25 keyword engine with:
     - intent detection ("what is", "formula for", "examples of", course codes)
     - spelling fixes from the lexicon + edit-distance suggestions
     - synonym expansion, light stemming, phrase and alias boosts
   It ranks documents (lessons, concepts, formulas, worked examples, practice,
   courses, past questions, further reading) and groups them by kind. The scorer is
   isolated (RecalroSearch) so a semantic re-ranker can be added later without
   changing callers.
   ========================================================================== */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.RecalroSearch = api;
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  const STOP = new Set("a an the of to in on for and or is are was be it its this that what whats which how do does did can could i me my we you please explain teach tell show about with by from into at as give learn study understand".split(" "));
  const INTENTS = [
    { id: "definition", re: /\b(what\s+is|what's|whats|what\s+are|define|definition\s+of|definition|meaning\s+of|meaning)\b/ },
    { id: "formula", re: /\b(formula|formulae|formulas|equation|equations)\b/ },
    { id: "example", re: /\b(worked\s+examples?|examples?|solved|how\s+to\s+solve|how\s+do\s+i\s+solve)\b/ },
    { id: "practice", re: /\b(practice|practise|exercises?|questions?|quiz|test\s+me)\b/ },
    { id: "pastq", re: /\b(past\s+questions?|past\s+papers?|pq|cbt)\b/ },
    { id: "teach", re: /\b(teach\s+me|explain|help\s+me\s+understand|learn)\b/ },
  ];
  const CODE = /\b([a-z]{2,4})\s*-?\s*(\d{3})\b/i;
  const normalize = (s) => String(s || "").toLowerCase().replace(/[\u2018\u2019`]/g, "'").replace(/'s\b/g, "").replace(/'/g, "");
  const stem = (t) => {
    if (t.length > 4 && t.endsWith("ies")) return t.slice(0, -3) + "y";
    if (t.length > 4 && /(ches|shes|xes|sses)$/.test(t)) return t.slice(0, -2);
    if (t.length > 3 && t.endsWith("s") && !t.endsWith("ss") && !t.endsWith("us") && !t.endsWith("is")) return t.slice(0, -1);
    return t;
  };
  const rawTokens = (s) => normalize(s).split(/[^a-z0-9]+/).filter(Boolean);
  function editDistance(a, b, max) {
    if (Math.abs(a.length - b.length) > max) return max + 1;
    let p2 = null, prev = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
      const cur = [i];
      let best = i;
      for (let j = 1; j <= b.length; j++) {
        let v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        if (p2 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, p2[j - 2] + 1);
        cur[j] = v;
        if (v < best) best = v;
      }
      if (best > max) return max + 1;
      p2 = prev; prev = cur;
    }
    return prev[b.length];
  }

  function createIndex(docs, lexicon = {}) {
    const fix = lexicon.misspellings || {};
    const groups = new Map(); // stemmed token -> Set of stemmed tokens in the same synonym group
    const phraseSyn = [];
    for (const g of lexicon.synonyms || []) {
      const singles = g.map((w) => rawTokens(w)).filter((t) => t.length === 1).map((t) => stem(t[0]));
      for (const w of g) {
        const t = rawTokens(w);
        if (t.length === 1) { const k = stem(t[0]); const set = groups.get(k) || new Set(); singles.forEach((x) => set.add(x)); groups.set(k, set); }
        else if (t.length > 1) phraseSyn.push({ phrase: t.join(" "), adds: singles });
      }
    }
    const toks = (s) => rawTokens(s).map((t) => stem(fix[t] || t));
    const FIELD = { title: 3, aliases: 2.5, snippet: 1, text: 1 };
    const entries = [], df = new Map(), vocab = new Set();
    let totalLen = 0;
    for (const d of docs) {
      const tf = new Map();
      let len = 0;
      for (const [f, w] of Object.entries(FIELD)) {
        const value = f === "aliases" ? (d.aliases || []).join(" ") : d[f];
        for (const t of toks(value)) { tf.set(t, (tf.get(t) || 0) + w); len += w; vocab.add(t); }
      }
      for (const t of tf.keys()) df.set(t, (df.get(t) || 0) + 1);
      totalLen += len;
      const names = [d.title, ...(d.aliases || [])].map((x) => toks(x).join(" ")).filter(Boolean);
      entries.push({ doc: d, tf, len, names });
    }
    const avg = totalLen / Math.max(1, entries.length), N = entries.length;
    const idf = (t) => { const n = df.get(t) || 0; return Math.log(1 + (N - n + 0.5) / (n + 0.5)); };
    const vocabList = [...vocab];

    function analyse(query) {
      const q = normalize(query).trim();
      const intents = INTENTS.filter((i) => i.re.test(q)).map((i) => i.id);
      const code = q.match(CODE);
      const courseCode = code && !/^\d/.test(code[1]) ? `${code[1].toUpperCase()} ${code[2]}` : null;
      let stripped = q;
      for (const i of INTENTS) stripped = stripped.replace(new RegExp(i.re.source, "g"), " ");
      const words = rawTokens(stripped).filter((t) => !STOP.has(t));
      const corrections = [];
      const terms = words.map((w) => {
        let t = stem(fix[w] || w);
        if (fix[w]) corrections.push([w, fix[w]]);
        if (!vocab.has(t) && t.length >= 4 && !/^\d+$/.test(t)) {
          const max = t.length >= 7 ? 2 : 1;
          let best = null, bestD = max + 1;
          for (const v of vocabList) { if (v.length < 3) continue; const dd = editDistance(t, v, max); if (dd < bestD) { bestD = dd; best = v; } }
          if (best) { corrections.push([w, best]); t = best; }
        }
        return t;
      });
      const expanded = new Map(terms.map((t) => [t, 1]));
      for (const t of terms) for (const s of groups.get(t) || []) if (!expanded.has(s)) expanded.set(s, 0.6);
      const joined = terms.join(" ");
      for (const p of phraseSyn) if (` ${rawTokens(stripped).join(" ")} `.includes(` ${p.phrase} `)) for (const s of p.adds) if (!expanded.has(s)) expanded.set(s, 0.6);
      // A query word counts as matched when the word or one of its synonyms is in the document.
      const termSets = terms.map((t) => new Set([t, ...(groups.get(t) || [])]));
      return { query: q, intents, courseCode, terms, termSets, expanded, phrase: joined, corrections };
    }

    function search(query, { limit = 60 } = {}) {
      const a = analyse(query);
      if (!a.terms.length && !a.courseCode) return { ...a, results: [] };
      const k1 = 1.2, b = 0.75, results = [];
      for (const e of entries) {
        let score = 0;
        for (const [t, w] of a.expanded) {
          const f = e.tf.get(t);
          if (!f) continue;
          score += w * idf(t) * ((f * (k1 + 1)) / (f + k1 * (1 - b + b * (e.len / avg))));
        }
        const matched = a.termSets.filter((set) => [...set].some((t) => e.tf.has(t))).length;
        const d = e.doc;
        if (a.courseCode && (d.code === a.courseCode || (d.aliases || []).some((x) => normalize(x).replace(/\s+/g, " ") === a.courseCode.toLowerCase()))) score += 12;
        if (!score) continue;
        // One- and two-word queries must match every word; longer questions most of them.
        // This keeps an unrelated lesson from surfacing on a single generic word ("effect").
        const need = a.terms.length <= 2 ? a.terms.length : Math.ceil(a.terms.length * 0.6);
        if (matched < need && !(a.courseCode && score >= 12)) continue;
        if (a.phrase && e.names.some((n) => n === a.phrase)) score += 8;
        else if (a.phrase && a.phrase.length > 3 && e.names.some((n) => n.includes(a.phrase))) score += 4;
        const it = a.intents;
        if (it.includes("definition")) score *= d.kind === "concept" ? 1.5 : d.kind === "lesson" ? 1.3 : 1;
        if (it.includes("formula")) score *= d.kind === "formula" ? 1.8 : 1;
        if (it.includes("example")) score *= d.kind === "example" ? 1.8 : 1;
        if (it.includes("practice")) score *= d.kind === "practice" || d.kind === "pastq" ? 1.5 : 1;
        if (it.includes("pastq")) score *= d.kind === "pastq" ? 2 : 1;
        if (d.kind === "lesson") score *= 1.15;
        results.push({ doc: d, score: +score.toFixed(3) });
      }
      results.sort((x, y) => y.score - x.score);
      return { ...a, results: results.slice(0, limit) };
    }
    return { search, analyse, size: N };
  }
  return { createIndex, normalize, stem, rawTokens, editDistance };
});

(function () {
  "use strict";
  if (typeof window === "undefined" || !window.R) return;
  const R = window.R;
  const S = window.RecalroSearch;
  const LOCAL = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
  // On localhost, localStorage "recalro-library" = "published" previews exactly what the live site serves.
  const FORCE_PUBLISHED = LOCAL && (() => { try { return localStorage.getItem("recalro-library") === "published"; } catch { return false; } })();
  const BASES = LOCAL && !FORCE_PUBLISHED ? ["/data/library-preview/", "/data/library/"] : ["/data/library/"];
  const lib = { state: "idle", base: null, index: null, docs: [], engine: null, promise: null, topics: new Map(), sources: null, books: null, chapters: new Map(), error: null };
  const getJSON = async (url) => { const r = await fetch(url, { cache: "no-cache", credentials: "same-origin" }); if (!r.ok) throw Object.assign(new Error(`HTTP ${r.status}`), { status: r.status }); return r.json(); };

  function load() {
    if (lib.state === "ready") return Promise.resolve(lib);
    if (!lib.promise) {
      lib.state = "loading";
      const tryBase = (i) => getJSON(`${BASES[i]}index.json`).then((ix) => ({ ix, base: BASES[i] })).catch((e) => (i + 1 < BASES.length && e.status === 404 ? tryBase(i + 1) : Promise.reject(e)));
      lib.promise = tryBase(0).then(async ({ ix, base }) => {
        const search = await getJSON(`${base}search.json`);
        lib.base = base; lib.index = ix; lib.docs = search.docs || [];
        lib.engine = S.createIndex(lib.docs, ix.lexicon || {});
        lib.state = "ready";
        R.emit?.("library-ready");
        return lib;
      }).catch((e) => { lib.state = "error"; lib.error = e; lib.promise = null; throw e; });
    }
    return lib.promise;
  }
  async function topic(id) {
    await load();
    if (!lib.index.topics[id]) return null;
    if (!lib.topics.has(id)) lib.topics.set(id, getJSON(`${lib.base}topics/${encodeURIComponent(id)}.json`).catch((e) => { lib.topics.delete(id); throw e; }));
    return lib.topics.get(id);
  }
  async function sources() {
    await load();
    if (!lib.sources) lib.sources = getJSON(`${lib.base}sources.json`).then((d) => new Map((d.sources || []).map((s) => [s.id, s]))).catch((e) => { lib.sources = null; throw e; });
    return lib.sources;
  }
  /* Hosted open textbooks. Only books the build included are listed (the published build includes cleared books only). */
  async function books() {
    await load();
    if (!lib.books) lib.books = getJSON(`${lib.base}books/index.json`).then((d) => d.books || []).catch((e) => { lib.books = null; if (e.status === 404) return []; throw e; });
    return lib.books;
  }
  async function chapter(bookId, chapterId) {
    const list = await books();
    const b = list.find((x) => x.id === bookId);
    if (!b || !b.chapters.some((c) => c.id === chapterId)) return null;
    const key = `${bookId}/${chapterId}`;
    if (!lib.chapters.has(key)) lib.chapters.set(key, getJSON(`${lib.base}books/${encodeURIComponent(bookId)}/${encodeURIComponent(chapterId)}.json`).catch((e) => { lib.chapters.delete(key); throw e; }));
    return { book: b, chapter: await lib.chapters.get(key) };
  }

  const KIND = {
    lesson: { label: "Lessons", icon: "book" },
    concept: { label: "Concepts and definitions", icon: "bulb" },
    formula: { label: "Formulas and laws", icon: "sigma" },
    example: { label: "Worked examples", icon: "edit" },
    practice: { label: "Practice questions", icon: "zap" },
    course: { label: "Courses", icon: "cap" },
    pastq: { label: "Past questions", icon: "clipboard" },
    book: { label: "In the textbooks", icon: "book" },
    reading: { label: "Further reading (external)", icon: "arrow-up-right" },
  };
  const ORDER = { default: ["lesson", "concept", "formula", "example", "practice", "book", "course", "pastq", "reading"], definition: ["concept", "lesson", "book", "formula", "example", "practice", "reading", "course", "pastq"], formula: ["formula", "lesson", "concept", "example", "practice", "book", "reading", "course", "pastq"], example: ["example", "lesson", "practice", "concept", "formula", "book", "reading", "course", "pastq"], practice: ["practice", "pastq", "lesson", "example", "concept", "formula", "book", "course", "reading"], pastq: ["pastq", "course", "practice", "lesson", "concept", "example", "formula", "book", "reading"] };

  /* Search, grouped for display, with the best-matching topic pulled out as the hero. */
  function search(query) {
    if (lib.state !== "ready") return null;
    const r = lib.engine.search(query);
    const byTopic = new Map();
    for (const { doc, score } of r.results) if (doc.topic && lib.index.topics[doc.topic]) byTopic.set(doc.topic, (byTopic.get(doc.topic) || 0) + score * (doc.kind === "lesson" || doc.kind === "concept" ? 1 : 0.5));
    const ranked = [...byTopic.entries()].sort((a, b) => b[1] - a[1]);
    const best = ranked[0] && (ranked.length === 1 || ranked[0][1] >= ranked[1][1] * 1.25 || r.results[0]?.doc.topic === ranked[0][0]) ? ranked[0][0] : null;
    // A course is the hero when its code was typed, or when the course itself is the best match (e.g. "Mechanics of Machines").
    const course = r.results.find((x, i) => x.doc.kind === "course" && ((r.courseCode && x.doc.code === r.courseCode) || i === 0))?.doc || null;
    const order = ORDER[r.intents.find((i) => ORDER[i])] || ORDER.default;
    const groups = order.map((kind) => ({ kind, ...KIND[kind], items: r.results.filter((x) => x.doc.kind === kind && !(x.doc.quest && window.R.formulas?.isOff(x.doc.quest))).slice(0, kind === "lesson" ? 6 : 5).map((x) => x.doc) })).filter((g) => g.items.length);
    return { ...r, groups, best, course, total: r.results.length };
  }

  const LIBRARY_STATES = { "ai-draft": "AI draft · not yet reviewed", beta: "Beta · checked by AI, not yet reviewed by an academic", "awaiting-review": "Awaiting academic review", "corrections-required": "Being corrected", "academically-verified": "Academically verified · not yet published", "approved-for-publication": "Approved · not yet published", published: "Reviewed" };
  R.library = {
    load, topic, sources, search, books, chapter,
    state: () => lib.state,
    ready: () => lib.state === "ready",
    mode: () => lib.index?.mode || null,
    notice: () => lib.index?.notice || "",
    index: () => lib.index,
    topicSummary: (id) => lib.index?.topics?.[id] || null,
    subject: (id) => lib.index?.subjects?.find((s) => s.id === id) || null,
    subjectsWithLessons: () => (lib.index?.subjects || []).filter((s) => s.modules.some((m) => m.topics.length)),
    lessonCount: (subjectId) => (lib.index?.subjects?.find((s) => s.id === subjectId)?.modules || []).reduce((n, m) => n + m.topics.length, 0),
    course: (id) => lib.index?.courses?.find((c) => c.id === id || c.pastqCourse === id) || null,
    forPastq: (course, concept) => { const hit = lib.index?.pastqConcepts?.[`${course}:${concept}`]; return hit && lib.index.topics[hit.topic] ? hit : null; },
    searchBook: (bookId, q) => (lib.state === "ready" ? lib.engine.search(q).results.map((x) => x.doc).filter((d) => d.kind === "book" && d.book === bookId).slice(0, 12) : []),
    topicBooks: (topicId) => lib.index?.topicBooks?.[topicId] || [],
    chapterLinks: (topicId) => lib.docs.filter((d) => d.kind === "reading" && d.url && d.id.endsWith(`:${topicId}`)),
    reviewLabel: (state) => LIBRARY_STATES[state] || state,
    kinds: KIND,
  };
})();
