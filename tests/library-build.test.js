'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.join(__dirname, '..');

test('library content validates', () => {
  const out = execFileSync(process.execPath, ['tools/library/build.mjs', '--check'], { cwd: ROOT, encoding: 'utf8' });
  assert.match(out, /^Library OK/);
});
test('published build contains no unreviewed topics', () => {
  execFileSync(process.execPath, ['tools/library/build.mjs'], { cwd: ROOT });
  const ix = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/library/index.json'), 'utf8'));
  assert.equal(ix.mode, 'published');
  for (const t of Object.values(ix.topics)) assert.equal(t.review.state, 'published');
  const files = fs.readdirSync(path.join(ROOT, 'data/library/topics'));
  for (const f of files) assert.equal(JSON.parse(fs.readFileSync(path.join(ROOT, 'data/library/topics', f), 'utf8')).review.state, 'published');
});
test('published search docs carry no text from unpublished topics', () => {
  execFileSync(process.execPath, ['tools/library/build.mjs'], { cwd: ROOT });
  const docs = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/library/search.json'), 'utf8'));
  const ix = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/library/index.json'), 'utf8'));
  for (const d of docs.docs || docs) {
    if (d.kind === 'topic' || d.kind === 'concept') assert.ok(ix.topics[d.topic], `${d.id} points at an unpublished topic`);
    if (d.id.startsWith('chapter:') && !ix.topics[d.id.split(':')[2]]) {
      const slug = d.id.split(':')[2].split('.').pop().replace(/-/g, ' ');
      assert.deepEqual(d.aliases, [slug], `${d.id} carries aliases from an unpublished topic`);
      assert.equal(d.topic, null);
    }
  }
});
test('every source used for adaptation is verified for commercial use, adaptation and AI processing', () => {
  const { sources } = JSON.parse(fs.readFileSync(path.join(ROOT, 'content/library/sources.json'), 'utf8'));
  for (const s of sources) if (s.use !== 'link-only') { assert.ok(['verified-publisher', 'permission-granted'].includes(s.verification), s.id); assert.ok(s.permissions.commercial && s.permissions.adapt && s.permissions.aiProcessing, s.id); }
  for (const s of sources.filter((x) => /NC/.test(x.license))) assert.equal(s.use, 'link-only', `${s.id} is non-commercial and must stay link-only`);
});
test('answers in authored items are internally consistent', () => {
  const dir = path.join(ROOT, 'content/library/topics');
  const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
  for (const f of walk(dir)) {
    const t = JSON.parse(fs.readFileSync(f, 'utf8'));
    for (const it of t.items) if (it.type === 'mcq') assert.ok(it.answer < it.options.length, it.id);
    const assess = t.lesson.blocks.find((b) => b.type === 'assess');
    assert.ok(t.items.filter((i) => i.use === 'assess').length >= assess.count, `${t.id} assessment pool`);
  }
});
