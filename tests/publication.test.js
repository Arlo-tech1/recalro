'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const pub = require('../lib/publication');
const { isStaticPathAllowed } = require('../server');

const ROOT = path.resolve(__dirname, '..');
const PAPER = 'f346025b34fd5e473ed43e20fa43cb46c5addcbb6074370393ef2fc0d3b0a734';
const cleared = (id) => ({ id, permission: { from: 'Rights holder', reference: 'Letter REF/1', date: '2027-01-10' }, approvedBy: 'Owner', approvedOn: '2027-01-11' });

test('allow-list: app files public; sources, drafts, private folders and credentials never', () => {
  for (const p of ['index.html', 'app/learn.js', 'vendor/katex/katex.min.js', 'data/library/index.json', 'data/pastq/index.json', 'data/pastq/paper-library.json',
    'admin.html', 'admin/portal.js', 'blog/index.html', 'sw.js', 'manifest.webmanifest', 'robots.txt', 'sitemap.xml', 'lib/branded-pdf.js', 'lib/exam-pdf.js', 'data/eksu/courses.json']) assert.ok(pub.isPublicPath(p), p);
  for (const p of ['server.js', 'lib/publication.js', 'api/teach.js', 'content/library/topics/physics/newtons-second-law.json', 'content/publication/clearance.json',
    'docs/learning/DEVELOPMENT_PROGRESS.md', 'private-content/eksu/approvals.json', 'the-pdf/x.pdf', '.env', 'app/.env', 'data/../server.js',
    'data/library-preview/index.json', 'data/library-preview/topics/physics/newtons-second-law.json', 'tools/build-public.mjs', 'assets/recalro-phases-1-3-updated.zip',
    'Recalro_Complete_Starter.zip', 'README.md', 'data/other/thing.json', 'dist/index.html', 'lib/office-text.js', 'lib/teach.js', 'public/index.html', 'data/eksu/notes.md']) assert.ok(!pub.isPublicPath(p), p);
});

test('draft library preview is public only when explicitly enabled', () => {
  assert.equal(pub.isPublicPath('data/library-preview/index.json'), false);
  assert.equal(pub.isPublicPath('data/library-preview/index.json', { preview: true }), true);
  assert.equal(isStaticPathAllowed('/data/library-preview/index.json'), false, 'server default must not serve drafts');
});

test('past questions and PDFs are withheld unless listed for publication', () => {
  assert.equal(pub.isPublicPath('data/pastq/eksu-gst118-2011-2012.json'), false);
  assert.equal(pub.isPublicPath(`past-papers/${PAPER}.pdf`), false);
  // The running server follows content/publication/clearance.json: anything not listed there is refused.
  assert.equal(isStaticPathAllowed(`/past-papers/${'a'.repeat(64)}.pdf`), false);
  assert.equal(isStaticPathAllowed('/data/pastq/eksu-abc999-2020-2021.json'), false);
  const clearance = { pastq: { collections: [cleared('eksu-gst118-2011-2012')], papers: [cleared(PAPER)] }, books: [] };
  assert.equal(pub.isPublicPath('data/pastq/eksu-gst118-2011-2012.json', { clearance }), true);
  assert.equal(pub.isPublicPath(`past-papers/${PAPER}.pdf`, { clearance }), true);
  assert.equal(pub.isPublicPath('data/pastq/eksu-gst112-2010-2011.json', { clearance }), false, 'only the cleared collection');
});

test('a clearance entry without a permission reference, approver or date clears nothing', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'recalro-clearance-'));
  const file = path.join(dir, 'clearance.json');
  const bad = [{ id: 'eksu-gst118-2011-2012', status: 'cleared' }, { ...cleared('a'), permission: { reference: ' ' } }, { ...cleared('b'), approvedBy: '' }, { ...cleared('c'), approvedOn: 'soon' }];
  fs.writeFileSync(file, JSON.stringify({ pastq: { cleared: { collections: bad, papers: bad } }, books: { cleared: bad } }));
  const c = pub.loadClearance(file);
  assert.equal(c.pastq.collections.length + c.pastq.papers.length + c.books.length, 0);
  assert.equal(pub.loadClearance(path.join(dir, 'missing.json')).pastq.collections.length, 0, 'missing file: nothing cleared');
});

test('owner-published past questions: only named items, only with an honest record, never books', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'recalro-owner-')), file = path.join(dir, 'clearance.json');
  const load = (block) => { fs.writeFileSync(file, JSON.stringify({ pastq: { ownerPublished: block }, books: { ownerPublished: block, cleared: [] } })); return pub.loadClearance(file); };
  const block = { decidedBy: 'Owner', decidedOn: '2026-12-28', writtenPermission: false, collections: [{ id: 'eksu-gst118-2011-2012' }], papers: [{ id: PAPER }] };
  const clearance = load(block);
  assert.equal(pub.isPublicPath(`past-papers/${PAPER}.pdf`, { clearance }), true);
  assert.equal(pub.isPublicPath(`past-papers/${'a'.repeat(64)}.pdf`, { clearance }), false, 'unlisted papers stay private');
  assert.equal(clearance.books.length, 0);
  for (const bad of [{ decidedBy: '' }, { decidedOn: 'soon' }, { writtenPermission: true }, { writtenPermission: undefined }]) {
    const c = load({ ...block, ...bad });
    assert.equal(c.pastq.collections.length + c.pastq.papers.length, 0, JSON.stringify(bad));
  }
});

test('books: only cleared books are public', () => {
  assert.equal(pub.isPublicPath('data/library/books/index.json'), true);
  assert.equal(pub.isPublicPath('data/library/books/forallx-yyc/ch01.json'), false);
  assert.equal(pub.isPublicPath('data/library/books/forallx-yyc/ch01.json', { clearance: { pastq: { collections: [], papers: [] }, books: [cleared('forallx-yyc')] } }), true);
});

test('repository state: nothing uncleared is tracked in public folders', () => {
  const tracked = execFileSync('git', ['ls-files', 'past-papers', 'data/pastq'], { cwd: ROOT, encoding: 'utf8' }).split('\n').filter(Boolean);
  const sets = pub.clearedSets(pub.loadClearance());
  for (const f of tracked) {
    if (f === 'data/pastq/index.json' || f === 'data/pastq/paper-library.json') continue;
    assert.ok(pub.isPublicPath(f, { sets }), `${f} is tracked but not cleared`);
  }
  const ix = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/pastq/index.json'), 'utf8'));
  const pl = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/pastq/paper-library.json'), 'utf8'));
  for (const c of ix.collections) assert.ok(sets.collections.has(c.id), `index lists uncleared ${c.id}`);
  for (const p of pl.papers) assert.ok(sets.papers.has(p.id), `paper library lists uncleared ${p.id}`);
});

test('production build: dist/ contains only published, cleared, allow-listed files', () => {
  execFileSync(process.execPath, [path.join(ROOT, 'tools/build-public.mjs')], { cwd: ROOT, stdio: 'pipe' });
  const out = [];
  (function walk(d) { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const a = path.join(d, e.name); e.isDirectory() ? walk(a) : out.push(path.relative(path.join(ROOT, 'dist'), a).split(path.sep).join('/')); } })(path.join(ROOT, 'dist'));
  assert.ok(out.includes('index.html') && out.includes('app/learn.js') && out.includes('data/library/index.json'));
  for (const f of out) {
    // lib/ is server-only apart from the two browser PDF modules (lib/publication.js PUBLIC_LIB).
    assert.ok(!/^(content|docs|tests|tools|lib|api|private-content|the-pdf|data\/library-preview|supabase)\//.test(f) || pub.PUBLIC_LIB.has(f), f);
    // Markdown only as third-party licence notices next to the bundled browser libraries.
    assert.ok(!/\.(md|zip|env|sql|mjs)$/.test(f) || /^assets\/vendor\/[^/]+\.md$/.test(f), f);
  }
  const ix = JSON.parse(fs.readFileSync(path.join(ROOT, 'dist/data/library/index.json'), 'utf8'));
  for (const [id, t] of Object.entries(ix.topics || {})) assert.equal(t.review.state, 'published', id);
  const search = JSON.parse(fs.readFileSync(path.join(ROOT, 'dist/data/library/search.json'), 'utf8'));
  for (const d of search.docs) if (d.topic && d.kind !== 'reading') assert.ok(ix.topics[d.topic], `search entry ${d.id} points at unpublished ${d.topic}`);
  // No draft lesson text leaks into the public build through any file.
  const draft = JSON.parse(fs.readFileSync(path.join(ROOT, 'content/library/topics/physics/newtons-second-law.json'), 'utf8'));
  assert.notEqual(draft.review.state, 'published', 'probe topic must be a draft');
  const probe = String(draft.summary).slice(0, 40);
  for (const f of out.filter((x) => x.startsWith('data/'))) assert.ok(!fs.readFileSync(path.join(ROOT, 'dist', f), 'utf8').includes(probe), `${f} contains draft lesson text`);
});

test('committed formula files match the content, and the switch-off list is valid', () => {
  // Vercel deploys the committed files as they are, so a stale build would go live unnoticed.
  const ix = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/library/formulas/index.json'), 'utf8')), lib = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/library/index.json'), 'utf8'));
  assert.equal(lib.formulas, Object.keys(ix.formulas).length);
  for (const f of Object.values(ix.formulas)) assert.ok(['beta', 'published'].includes(f.review.state), f.id);
  const off = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/formulas-off.json'), 'utf8'));
  assert.equal(typeof off.all, 'boolean'); assert.ok(Array.isArray(off.off));
  for (const x of off.off) assert.ok(ix.formulas[typeof x === 'string' ? x : x.id], JSON.stringify(x));
  assert.ok(pub.isPublicPath('data/formulas-off.json')); assert.ok(!pub.isPublicPath('data/other.json'));
});
