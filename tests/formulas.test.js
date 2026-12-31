'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const M = require('../app/formula-math.js');
const Z = require('../app/formula-quiz.js');
const X = require('../app/formulas.js');
const { mergeStates } = require('../app/state-merge.js');
const SRC = path.join(__dirname, '../content/library');
const lib = import('../tools/library/formulas.mjs');
const all = lib.then((m) => { const q = m.loadFormulas(SRC); return { m, q, drafts: m.buildFormulas(q, { drafts: true }) }; });

test('equivalent answers are accepted and different ones are not', () => {
  const p = (s) => M.parse(s, ['F', 'm', 'a', 'v', 'u', 't']);
  assert.ok(M.equivalent(p('m*a'), p('a*m')));
  assert.ok(M.equivalent(p('(v-u)/t'), p('v/t-u/t')));
  assert.ok(!M.equivalent(p('v-u/t'), p('(v-u)/t')));
  assert.ok(!M.equivalent(p('m/a'), p('m*a')));
  assert.throws(() => M.parse('m*(a', ['m', 'a']));
});
test('numbers: rounding tolerance, unit conversion, wrong units and scientific notation', () => {
  const ok = (t, a, u) => M.gradeNumber(t, a, u).ok;
  assert.ok(ok('6', 6, 'm/s'));
  assert.ok(ok('0.006 km/s', 6, 'm/s'));
  assert.ok(ok('21.6 km/h', 6, 'm/s'));
  assert.ok(ok('1.2 x 10^3', 1200, 'N'));
  assert.ok(ok('1.2 kN', 1200, 'N'));
  assert.ok(!ok('6 kg', 6, 'm/s'));
  assert.ok(!ok('60', 6, 'm/s'));
  assert.ok(!ok('', 6, 'm/s'));
});
test('every formula passes the content checks and sits in a path', async () => {
  const { q } = await all;
  assert.deepEqual(q.errors.filter((e) => !/source|topic/i.test(e.msg)), []);
  assert.ok(q.formulas.size >= 20);
});
test('unreviewed formulas are left out of the public build entirely', async () => {
  const { m, q } = await all, pub = m.buildFormulas(q);
  const { liveAs } = await import('../tools/library/review-lib.mjs');
  const published = [...q.formulas.values()].filter((f) => liveAs(f)).map((f) => f.id);
  assert.deepEqual(Object.keys(pub.index.formulas).sort(), published.sort());
  assert.equal(pub.docs.length, published.length);
  // One published formula: only that one appears, with no trace of its unpublished neighbours.
  const formulas = new Map([...q.formulas].map(([id, f]) => [id, structuredClone(f)]));
  const [first] = formulas.keys(); for (const f of formulas.values()) f.review.state = 'ai-draft'; formulas.get(first).review.state = 'published';
  const one = m.buildFormulas({ ...q, formulas });
  assert.deepEqual(Object.keys(one.index.formulas), [first]);
  const text = JSON.stringify([one.index, [...one.bundles.values()], one.docs]);
  for (const id of formulas.keys()) if (id !== first) assert.ok(!text.includes(`"${id}"`), id);
});
test('every generated question has one right answer and marks it right', async () => {
  const { drafts } = await all; let n = 0;
  for (const b of drafts.bundles.values()) {
    const map = new Map(b.formulas.map((f) => [f.id, f]));
    for (const f of b.formulas) for (const kind of ['learn', 'recall', 'apply', 'focus', 'mastery', 'calcs', 'practice', 'exam']) for (const seed of [1, 2, 3]) for (const spec of Z.plan(kind, [f], seed)) {
      const s = Z.build(spec, map); n++;
      const right = s.kind === 'options' ? s.options.findIndex((o) => o.ok) : s.kind === 'match' ? Object.fromEntries(s.left.map((l) => [l.id, l.id])) : s.kind === 'order' ? s.order : s.kind === 'number' ? `${s.answer}${s.unit && s.unit !== '°' ? ` ${s.unit}` : ''}` : s.target;
      assert.equal(Z.grade(s, right).ok, true, `${f.id} ${spec.type}`);
      if (s.kind === 'options') { assert.equal(s.options.filter((o) => o.ok).length, 1); s.options.forEach((o, i) => { if (!o.ok) assert.equal(Z.grade(s, i).ok, false, `${f.id} ${spec.type}`); }); }
      assert.doesNotMatch(JSON.stringify({ ...s, f: 0 }), /undefined|NaN/);
    }
  }
  assert.ok(n > 1000);
});

const skills = ['recall', 'variables', 'apply'], DAY = 864e5, T = Date.parse('2027-01-10T09:00:00Z');
const ev = (list) => list.map(([day, skill, correct = true, assisted = false]) => ({ at: new Date(T + day * DAY).toISOString(), skill, correct, assisted }));
const good = [[0, 'recall'], [0, 'variables'], [0, 'variables'], [0, 'apply'], [0, 'apply'], [0, 'recall']];
const state = (list, extra) => X.mastery({ evidence: ev(list), skills, learned: true, now: T + 5 * DAY, ...extra });
test('the formula builder always offers every tile the answer needs', async () => {
  const { drafts } = await all;
  for (const b of drafts.bundles.values()) {
    const map = new Map(b.formulas.map((f) => [f.id, f]));
    for (const f of b.formulas) for (const kind of ['learn', 'recall', 'mastery', 'practice']) for (const spec of Z.plan(kind, [f], 3)) {
      const q = Z.build(spec, map); if (q.kind !== 'build') continue;
      const need = { n: new Set(), v: new Set(), fn: new Set() };
      (function walk(e) { if (!e) return; if (e.n != null) need.n.add(String(e.n)); if (e.v) need.v.add(e.v); if (e.fn && e.fn !== 'sqrt') need.fn.add(e.fn); if (e.fn === 'sqrt') assert.ok(q.keys.root, f.id); [e.a, e.b, e.neg].forEach(walk); })(M.parse(q.target, [...(f.vars || []).map((v) => v.s), 'x']));
      for (const v of need.v) assert.ok(q.keys.symbols.some((s) => s.s === v), `${f.id} ${q.type}: no tile for ${v}`);
      for (const v of need.fn) assert.ok(q.keys.fns.includes(v), `${f.id} ${q.type}: no tile for ${v}`);
      if (!q.keys.digits) for (const v of need.n) assert.ok(q.keys.nums.includes(v), `${f.id} ${q.type}: no tile for ${v}`);
    }
  }
});
test('mastery is earned: opening, reading and one-day practice are not enough', () => {
  assert.equal(X.mastery({ evidence: [], skills }).state, 'new');
  assert.equal(X.mastery({ evidence: [], skills, opened: true }).state, 'discovered');
  assert.equal(X.mastery({ evidence: [], skills, learned: true }).state, 'learning');
  assert.equal(state(good).state, 'practising');
  assert.equal(state([...good, [2, 'recall']]).state, 'mastered');
  assert.notEqual(state([...good, [2, 'recall', true, true]]).state, 'mastered', 'a hinted recall does not count');
});
test('mastery can be lost, by mistakes or by fading', () => {
  const done = [...good, [2, 'recall']];
  assert.equal(state([...done, [3, 'recall', false]]).state, 'revision');
  assert.equal(state([...done, [3, 'apply', false], [3, 'apply', false]]).state, 'revision');
  const card = { due: new Date(T + 4 * DAY).toISOString() };
  assert.equal(state(done, { card, retention: 0.6 }).state, 'revision');
  assert.equal(state(done, { card, retention: 0.95 }).state, 'mastered');
});
test('revision rating follows recall, and ignores retries', () => {
  const a = (skill, correct, x = {}) => ({ skill, correct, assisted: false, ...x });
  assert.equal(X.ratingFor([a('apply', true)]), null);
  assert.equal(X.ratingFor([a('recall', true)]), 'Good');
  assert.equal(X.ratingFor([a('recall', true, { assisted: true })]), 'Hard');
  assert.equal(X.ratingFor([a('recall', false), a('recall', true, { retry: true })]), 'Again');
});
test('node ids are unique and each unit ends with mastery then its reward', async () => {
  const { drafts } = await all;
  for (const p of drafts.index.paths) {
    const nodes = X.nodesOf(p);
    assert.equal(new Set(nodes.map((n) => n.id)).size, nodes.length);
    for (const u of p.units) assert.deepEqual(nodes.filter((n) => n.unit === u.id).slice(-2).map((n) => n.kind), ['mastery', 'reward']);
  }
});
test('two devices keep each other’s nodes; an unfinished challenge is taken whole', () => {
  const at = '2027-01-10T09:00:00.000Z';
  const a = { formulaQuest: { nodes: { 'x/learn': { at } }, active: { id: 'a', i: 3, steps: [1, 2, 3, 4] } } }, b = { formulaQuest: { nodes: { 'y/learn': { at } }, active: { id: 'b', i: 1, steps: [9] } } };
  const m = mergeStates(a, b).formulaQuest;
  assert.deepEqual(Object.keys(m.nodes).sort(), ['x/learn', 'y/learn']);
  assert.ok(['a', 'b'].includes(m.active.id));
  assert.equal(m.active.steps.length, m.active.id === 'a' ? 4 : 1);
});
test('maths in every generated question, answer and review sheet can be shown', async () => {
  const { m, q, drafts } = await all, { formulaSheet } = await import('../tools/library/formula-sheet.mjs');
  assert.deepEqual(m.brokenTeX('$90\\text{ %}$ and $90\\%$'), ['90\\text{ %}'], 'the check itself works');
  const map = new Map([...drafts.bundles.values()].flatMap((b) => b.formulas || []).map((f) => [f.id, f]));
  for (const f of q.formulas.values()) assert.deepEqual(m.brokenTeX(formulaSheet(f, 'today')), [], `sheet ${f.id}`);
  assert.ok(map.size >= q.formulas.size);
  for (const f of map.values()) for (const kind of ['learn', 'recall', 'apply', 'mastery', 'calcs']) for (const spec of Z.plan(kind, [f], 3, { limit: 8 })) {
    const { f: _, ...s } = Z.build(spec, map);
    assert.deepEqual(m.brokenTeX([s, `$${s.answerTex || 'x'}$`]), [], `${f.id} ${spec.type}`);
  }
});
