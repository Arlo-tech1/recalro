'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const load = () => import('../tools/library/review-lib.mjs');
const base = () => JSON.parse(fs.readFileSync(path.join(__dirname, '../content/library/topics/physics/newtons-second-law.json'), 'utf8'));
const pass = (keys) => Object.fromEntries(keys.map((k) => [k, k === 'maths' ? 'n/a' : 'pass']));

test('an AI draft with its draft history is valid but cannot be published', async () => {
  const { reviewProblems } = await load();
  const t = base();
  assert.deepEqual(reviewProblems(t), []);
  t.review.state = 'published';
  const p = reviewProblems(t).join(' ');
  assert.match(p, /academically-verified entry/);
  assert.match(p, /approvedBy/);
});

test('publication needs a named reviewer, a passed checklist on this exact content, and owner approval', async () => {
  const { reviewProblems, contentHash, CHECK_KEYS } = await load();
  const t = base();
  t.review.history.push({ state: 'academically-verified', by: 'Dr A. Reviewer', at: '2027-01-05', version: 1, contentHash: contentHash(t), checklist: pass(CHECK_KEYS) });
  Object.assign(t.review, { state: 'published', reviewedBy: 'Dr A. Reviewer', reviewedAt: '2027-01-05', approvedBy: 'Owner', approvedAt: '2027-01-06' });
  assert.deepEqual(reviewProblems(t), []);

  const edited = JSON.parse(JSON.stringify(t)); edited.summary += ' (edited)';
  assert.match(reviewProblems(edited).join(' '), /content changed after academic verification/);

  const failed = JSON.parse(JSON.stringify(t)); failed.review.history.at(-1).checklist.questions = 'fail';
  assert.match(reviewProblems(failed).join(' '), /checklist not passed: questions/);

  const noOwner = JSON.parse(JSON.stringify(t)); noOwner.review.approvedBy = null;
  assert.match(reviewProblems(noOwner).join(' '), /owner approval/);
});

test('an AI or automated check never counts as academic review', async () => {
  const { reviewProblems, contentHash, CHECK_KEYS } = await load();
  const t = base();
  t.review.history.push({ state: 'academically-verified', by: 'Claude model check', at: '2027-01-05', version: 1, contentHash: contentHash(t), checklist: pass(CHECK_KEYS) });
  Object.assign(t.review, { state: 'academically-verified', reviewedBy: 'Claude model check', reviewedAt: '2027-01-05' });
  assert.match(reviewProblems(t).join(' '), /AI or automated check cannot stand in/);
});

test('corrections after a verification void it', async () => {
  const { lastVerification, contentHash, CHECK_KEYS } = await load();
  const t = base();
  t.review.history.push({ state: 'academically-verified', by: 'Dr A', at: '2027-01-05', version: 1, contentHash: contentHash(t), checklist: pass(CHECK_KEYS) });
  assert.ok(lastVerification(t));
  t.review.history.push({ state: 'corrections-required', by: 'Dr A', at: '2027-01-07', version: 1, contentHash: contentHash(t), note: 'fix q3' });
  assert.equal(lastVerification(t), null);
});

test('transitions: drafts cannot jump to published; publishing only from approved-for-publication', async () => {
  const { TRANSITIONS } = await load();
  assert.ok(!TRANSITIONS['ai-draft'].includes('published'));
  assert.ok(!TRANSITIONS['awaiting-review'].includes('published'));
  assert.ok(!TRANSITIONS['academically-verified'].includes('published'));
  for (const [from, tos] of Object.entries(TRANSITIONS)) if (tos.includes('published')) assert.equal(from, 'approved-for-publication');
});

test('every library topic has a valid review record and none is published without review', async () => {
  const { reviewProblems } = await load();
  const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(path.join(d, e.name)) : e.name.endsWith('.json') ? [path.join(d, e.name)] : []);
  for (const f of walk(path.join(__dirname, '../content/library/topics'))) {
    const t = JSON.parse(fs.readFileSync(f, 'utf8'));
    assert.deepEqual(reviewProblems(t), [], t.id);
  }
});
