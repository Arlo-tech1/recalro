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

test('beta: public only with a complete record, never with a reviewer, never after an edit, never for a lesson', async () => {
  const { reviewProblems, liveAs, contentHash, BETA_CHECKS, TRANSITIONS, CHECK_KEYS } = await load();
  const f = JSON.parse(fs.readFileSync(path.join(__dirname, '../content/library/formulas/physics/newton-second-law.json'), 'utf8'));
  const beta = (x) => { x.review.beta = { authorisedBy: 'Owner', at: '2026-12-31', version: x.review.version, contentHash: contentHash(x), checks: Object.fromEntries(Object.keys(BETA_CHECKS).map((k) => [k, 'pass'])) }; x.review.state = 'beta'; return x; };
  beta(f);
  assert.deepEqual(reviewProblems(f), []); assert.equal(liveAs(f), 'beta');
  const named = structuredClone(f); named.review.reviewedBy = 'Dr A'; assert.match(reviewProblems(named).join(), /must not carry an academic reviewer/);
  const edited = structuredClone(f); edited.what += ' Changed.'; assert.match(reviewProblems(edited).join(), /content changed after the beta checks/); assert.equal(liveAs(edited), null);
  const partial = structuredClone(f); delete partial.review.beta.checks.worked; assert.match(reviewProblems(partial).join(), /not passed: worked/); assert.equal(liveAs(partial), null);
  assert.equal(liveAs({ ...f, review: { ...f.review, beta: undefined } }), null);
  assert.match(reviewProblems(beta(base())).join(), /only Formula Quest formulas/); // a lesson
  assert.ok(!TRANSITIONS.beta.includes('published'), 'beta can never turn into published without a review');
  // A finished review waiting for the owner stays visible, still labelled beta. A correction takes it down.
  const verified = structuredClone(f); verified.review.history.push({ state: 'academically-verified', by: 'Dr A', at: '2027-01-05', version: 1, contentHash: contentHash(verified), checklist: pass(CHECK_KEYS) });
  Object.assign(verified.review, { state: 'academically-verified', reviewedBy: 'Dr A', reviewedAt: '2027-01-05' });
  assert.deepEqual(reviewProblems(verified), []); assert.equal(liveAs(verified), 'beta');
  verified.review.state = 'corrections-required'; assert.equal(liveAs(verified), null);
});

test('no formula claims an academic review it has not had', () => {
  const root = path.join(__dirname, '../content/library/formulas');
  for (const d of fs.readdirSync(root, { withFileTypes: true }).filter((e) => e.isDirectory())) for (const n of fs.readdirSync(path.join(root, d.name))) {
    const f = JSON.parse(fs.readFileSync(path.join(root, d.name, n), 'utf8')); if (!f.review) continue;
    const verified = f.review.history.some((h) => h.state === 'academically-verified');
    if (!verified) assert.ok(!f.review.reviewedBy && !f.review.reviewedAt && f.review.state !== 'published', f.id);
  }
});
