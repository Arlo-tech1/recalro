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
test('published build includes only cleared textbooks', () => {
  execFileSync(process.execPath, ['tools/library/build.mjs'], { cwd: ROOT });
  const pub = require('../lib/publication.js');
  const cleared = pub.clearedSets(pub.loadClearance()).books;
  const dir = path.join(ROOT, 'data/library/books');
  const index = JSON.parse(fs.readFileSync(path.join(dir, 'index.json'), 'utf8'));
  for (const b of index.books) assert.ok(cleared.has(b.id), `books index lists uncleared book ${b.id}`);
  for (const d of fs.readdirSync(dir, { withFileTypes: true }).filter((e) => e.isDirectory())) assert.ok(cleared.has(d.name), `uncleared book folder ${d.name}`);
  const ix = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/library/index.json'), 'utf8'));
  for (const b of ix.books || []) assert.ok(cleared.has(b.id), `index lists uncleared book ${b.id}`);
  for (const links of Object.values(ix.topicBooks || {})) for (const l of links) assert.ok(cleared.has(l.book), `topic links uncleared book ${l.book}`);
  const { docs } = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/library/search.json'), 'utf8'));
  for (const d of docs) if (d.kind === 'book' || d.book) assert.ok(cleared.has(d.book), `${d.id} points at uncleared book ${d.book}`);
});
test('hosted textbooks are verified for hosting and carry attribution and a statement of changes', () => {
  const { sources } = JSON.parse(fs.readFileSync(path.join(ROOT, 'content/library/sources.json'), 'utf8'));
  const dir = path.join(ROOT, 'content/library/books');
  for (const id of fs.existsSync(dir) ? fs.readdirSync(dir) : []) {
    const b = JSON.parse(fs.readFileSync(path.join(dir, id, 'book.json'), 'utf8'));
    const s = sources.find((x) => x.id === b.source);
    assert.ok(s, `${id}: unknown source`);
    assert.equal(s.use, 'host', `${id}: source must be use "host"`);
    assert.ok(s.permissions.host && s.permissions.adapt && s.permissions.commercial, `${id}: hosting, adaptation and commercial use must be permitted`);
    assert.ok(!/\b(NC|ND)\b/.test(b.license), `${id}: NC/ND licences cannot be hosted in converted form`);
    for (const f of ['attribution', 'changes', 'licenseUrl', 'sourceUrl', 'sourceCommit']) assert.ok(b[f] && String(b[f]).trim(), `${id}: missing ${f}`);
  }
});
test('preview build writes chapters with neighbours, sections and only valid lesson links', () => {
  execFileSync(process.execPath, ['tools/library/build.mjs', '--drafts'], { cwd: ROOT });
  const base = path.join(ROOT, 'data/library-preview');
  const ix = JSON.parse(fs.readFileSync(path.join(base, 'index.json'), 'utf8'));
  const { books } = JSON.parse(fs.readFileSync(path.join(base, 'books/index.json'), 'utf8'));
  for (const b of books) {
    assert.ok(b.attribution && b.changes, `${b.id}: attribution shown in the reader`);
    b.chapters.forEach((c, i) => {
      const ch = JSON.parse(fs.readFileSync(path.join(base, 'books', b.id, `${c.id}.json`), 'utf8'));
      assert.equal(ch.prev?.id ?? null, b.chapters[i - 1]?.id ?? null);
      assert.equal(ch.next?.id ?? null, b.chapters[i + 1]?.id ?? null);
      assert.ok(ch.md.length > 200, `${c.id}: chapter text`);
      assert.doesNotMatch(ch.md, /\\(emph|textbf|gls|label|ref|begin|end|item)\b/, `${c.id}: leftover LaTeX`);
      for (const tid of ch.topics) assert.ok(ix.topics[tid], `${c.id} links missing lesson ${tid}`);
    });
  }
});
