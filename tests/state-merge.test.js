'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { mergeStates } = require('../app/state-merge.js');

test('unions activity by id and keeps chronological order', () => {
  const a = { activity: [{ id: 'a1', at: '2026-12-01T10:00:00Z' }, { id: 'a3', at: '2026-12-03T10:00:00Z' }] };
  const b = { activity: [{ id: 'a2', at: '2026-12-02T10:00:00Z' }, { id: 'a1', at: '2026-12-01T10:00:00Z' }] };
  assert.deepEqual(mergeStates(a, b).activity.map((x) => x.id), ['a1', 'a2', 'a3']);
});

test('newer record wins on collision; loser only fills missing keys', () => {
  const a = { learn: { sessions: { t1: { key: 't1', step: 2, updatedAt: '2026-12-01T10:00:00Z' } } } };
  const b = { learn: { sessions: { t1: { key: 't1', step: 9, updatedAt: '2026-12-02T10:00:00Z', completedAt: 'x' } } } };
  const m = mergeStates(a, b);
  assert.equal(m.learn.sessions.t1.step, 9);
  assert.equal(m.learn.sessions.t1.completedAt, 'x');
});

test('offline progress from both devices survives (different keys)', () => {
  const a = { learn: { sessions: { t1: { step: 1, updatedAt: '2026-12-01T10:00:00Z' } } }, customCards: [{ id: 'c1' }] };
  const b = { learn: { sessions: { t2: { step: 4, updatedAt: '2026-12-01T11:00:00Z' } } }, customCards: [{ id: 'c2' }] };
  const m = mergeStates(a, b);
  assert.deepEqual(Object.keys(m.learn.sessions).sort(), ['t1', 't2']);
  assert.deepEqual(m.customCards.map((c) => c.id).sort(), ['c1', 'c2']);
});

test('atomic paths come from the preferred side', () => {
  const m = mergeStates({ pastq: { active: { id: 'mine' } } }, { pastq: { active: { id: 'theirs', extra: 1 } } });
  assert.deepEqual(m.pastq.active, { id: 'mine' });
});

test('a formula exam open on one device is kept; a finished challenge is not reopened', () => {
  const ex = { id: 'e1', startedAt: '2026-12-30T10:00:00Z', answers: { 0: {} }, done: false };
  assert.equal(mergeStates({ formulaQuest: { exam: null }, activity: [] }, { formulaQuest: { exam: ex }, activity: [] }).formulaQuest.exam.id, 'e1');
  assert.equal(mergeStates({ formulaQuest: { exam: ex } }, { formulaQuest: { exam: { ...ex, done: true } } }).formulaQuest.exam.done, true);
  const other = { formulaQuest: { active: { id: 's1' } }, activity: [] };
  assert.equal(mergeStates({ formulaQuest: { active: null }, activity: [] }, other).formulaQuest.active.id, 's1');
  assert.equal(mergeStates({ formulaQuest: { active: null }, activity: [{ id: 's1:end', at: '2026-12-30T10:00:00Z' }] }, other).formulaQuest.active, null);
});
