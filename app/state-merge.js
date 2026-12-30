/* Merges two copies of a learner's state document (e.g. this device and the cloud) so
   that progress recorded on either side is not lost.

   Rules (deliberately simple and predictable):
   - Arrays of records with an `id` are unioned by id. When both sides hold the same id,
     the copy with the newer timestamp (updatedAt / last / at / finishedAt) wins; otherwise
     the preferred side ("local") wins.
   - Arrays of primitives are unioned, keeping order.
   - Plain objects are merged key by key, recursively. Records that carry a timestamp are
     treated as a unit: the newer one wins.
   - Scalars and anything else: the preferred side wins.
   - ATOMIC paths are taken whole from the preferred side (in-progress sessions).
   Known trade-off: an item deleted on one device while the other device still has it can
   reappear after a conflicting edit. Losing a deletion is safer than losing progress.

   Works in the browser (window.RecalroStateMerge) and in Node (module.exports) for tests. */
(function (root) {
  "use strict";
  const ATOMIC = new Set(["pastq.active", "learn.active", "formulaQuest.active", "formulaQuest.exam"]);
  const TS_FIELDS = ["updatedAt", "last", "finishedAt", "at"];
  const isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
  const stamp = (v) => {
    if (!isObj(v)) return null;
    for (const f of TS_FIELDS) { const t = Date.parse(v[f]); if (Number.isFinite(t)) return t; }
    return null;
  };
  const clone = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));

  function newer(a, b) {
    // Returns the record to keep when a (preferred) and b collide.
    const ta = stamp(a), tb = stamp(b);
    if (ta != null && tb != null && tb > ta) return b;
    return a;
  }

  function mergeArrays(a, b, path) {
    const allRecords = (arr) => arr.length && arr.every((x) => isObj(x) && (typeof x.id === "string" || typeof x.id === "number"));
    if ((allRecords(a) || !a.length) && (allRecords(b) || !b.length) && (a.length || b.length)) {
      const out = new Map();
      for (const x of b) out.set(String(x.id), clone(x));
      for (const x of a) {
        const key = String(x.id);
        if (!out.has(key)) { out.set(key, clone(x)); continue; }
        const theirs = out.get(key), winner = newer(x, theirs), loser = winner === x ? theirs : x;
        out.set(key, mergeValue(winner, loser, path, true));
      }
      const list = [...out.values()];
      // Keep chronological order for logs (activity, attempts) when every item has a timestamp.
      if (list.every((x) => stamp(x) != null)) list.sort((x, y) => stamp(x) - stamp(y));
      return list;
    }
    if (a.every((x) => !isObj(x) && !Array.isArray(x)) && b.every((x) => !isObj(x) && !Array.isArray(x))) {
      const seen = new Set(); const out = [];
      for (const x of [...a, ...b]) { const k = typeof x + ":" + String(x); if (!seen.has(k)) { seen.add(k); out.push(x); } }
      return out;
    }
    return clone(a);
  }

  // `winnerIsWhole`: when called for a colliding record, a is the winning copy and only
  // missing keys are filled from b.
  function mergeValue(a, b, path, winnerIsWhole = false) {
    if (a === undefined) return clone(b);
    if (b === undefined) return clone(a);
    if (ATOMIC.has(path)) return clone(a);
    if (Array.isArray(a) && Array.isArray(b)) return mergeArrays(a, b, path);
    if (isObj(a) && isObj(b)) {
      if (!winnerIsWhole && stamp(a) != null && stamp(b) != null) return clone(newer(a, b));
      const out = {};
      for (const k of new Set([...Object.keys(b), ...Object.keys(a)])) {
        out[k] = winnerIsWhole && k in a && !(isObj(a[k]) || Array.isArray(a[k])) ? clone(a[k]) : mergeValue(a[k], b[k], path ? `${path}.${k}` : k);
      }
      return out;
    }
    return clone(a);
  }

  /* A challenge or exam open on only one side is kept, unless its results are already in. */
  function pickSession(out, a, b) {
    if (!isObj(out.formulaQuest) || !isObj(a) || !isObj(b)) return;
    const ended = (x) => (out.activity || []).some((r) => r && r.id === `${x.id}:end`);
    if (!a.active && b.active && !ended(b.active)) out.formulaQuest.active = clone(b.active);
    const x = a.exam, y = b.exam;
    if (y && (!x || (x.id === y.id ? y.done && !x.done : Date.parse(y.startedAt) > Date.parse(x.startedAt)))) out.formulaQuest.exam = clone(y);
  }

  /* preferred: the copy whose scalar values win on a tie (normally this device). */
  function mergeStates(preferred, other) {
    if (!isObj(preferred)) return clone(other);
    if (!isObj(other)) return clone(preferred);
    const out = mergeValue(preferred, other, "");
    pickSession(out, preferred.formulaQuest, other.formulaQuest);
    return out;
  }

  const api = { mergeStates };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.RecalroStateMerge = api;
})(typeof window !== "undefined" ? window : globalThis);
