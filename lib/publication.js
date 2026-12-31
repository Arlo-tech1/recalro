'use strict';
/* Publication rules: what may leave this repository and reach students.

   Used by three things that must agree:
   - server.js decides which static files it will serve;
   - tools/build-public.mjs assembles the production folder (dist/) that
     Vercel serves, and refuses to finish if anything unpublished got in;
   - the tests.

   The rule is an allow-list with a publication-state filter on top. A file is
   public only if (1) it sits in an allowed place, (2) its type is allowed, and
   (3) for academic material, the clearance record says it is cleared.
   Everything else is private by default, including anything added later. */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const CLEARANCE_FILE = path.join(ROOT, 'content', 'publication', 'clearance.json');

// Top-level files the site needs.
const PUBLIC_FILES = new Set(['index.html', 'privacy.html', 'terms.html', 'app.js', 'auth.css', 'legal.css', 'marketing.css', 'styles.css',
  'admin.html', 'offline.html', 'manifest.webmanifest', 'pwa.js', 'sw.js', 'robots.txt', 'sitemap.xml']);
// Folders served as they are. data/ is handled separately below.
const PUBLIC_DIRS = new Set(['app', 'admin', 'auth', 'assets', 'blog', 'marketing', 'vendor']);
// Browser modules that live in lib/ (the rest of lib/ is server-only).
const PUBLIC_LIB = new Set(['lib/branded-pdf.js', 'lib/exam-pdf.js']);
// Public reference data: university programme and course listings (no examination material).
const PUBLIC_DATA_DIRS = new Set(['data/eksu']);
const DENY_EXT = new Set(['.zip', '.md', '.py', '.swift', '.sh', '.toml', '.sql', '.env', '.log', '.mjs', '.map', '.ts', '.tex']);
// Built library output. Only published topics and cleared books are ever written here.
const LIBRARY_DIR = 'data/library';
const LIBRARY_PREVIEW_DIR = 'data/library-preview';
// Formulas switched off after release. The app reads it fresh, so one small edit takes a formula down.
const FORMULAS_OFF = 'data/formulas-off.json';
// Past questions: these two catalogue files are always public (they list only cleared items).
const PASTQ_CATALOGUES = new Set(['data/pastq/index.json', 'data/pastq/paper-library.json']);

const EMPTY = Object.freeze({ pastq: { collections: [], papers: [] }, books: [] });

/* An entry counts as cleared only with a written permission reference, the
   person who approved publication and the date. A bare "status: cleared" is not enough. */
function validEntry(e) {
  return !!(e && typeof e.id === 'string' && e.id &&
    e.permission && typeof e.permission.reference === 'string' && e.permission.reference.trim() &&
    typeof e.approvedBy === 'string' && e.approvedBy.trim() &&
    typeof e.approvedOn === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(e.approvedOn));
}

/* Past questions only: named items the site owner chose to publish without written
   permission (pastq.ownerPublished). It needs a name, a date and writtenPermission: false,
   so the record can never be mistaken for a permission. Books cannot use this route. */
function ownerPublished(block, key) {
  const ok = block && block.writtenPermission === false && typeof block.decidedBy === 'string' && block.decidedBy.trim() &&
    typeof block.decidedOn === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(block.decidedOn) && Array.isArray(block[key]);
  return ok ? block[key].filter((e) => e && typeof e.id === 'string' && e.id) : [];
}

function loadClearance(file = CLEARANCE_FILE) {
  let raw;
  try { raw = JSON.parse(fs.readFileSync(file, 'utf8')); }
  catch { return EMPTY; } // missing or unreadable: nothing is cleared
  const list = (v) => (Array.isArray(v) ? v.filter(validEntry) : []);
  return {
    pastq: {
      collections: [...list(raw?.pastq?.cleared?.collections), ...ownerPublished(raw?.pastq?.ownerPublished, 'collections')],
      papers: [...list(raw?.pastq?.cleared?.papers), ...ownerPublished(raw?.pastq?.ownerPublished, 'papers')],
    },
    books: list(raw?.books?.cleared),
  };
}

const ids = (list) => new Set(list.map((e) => e.id));
function clearedSets(clearance) {
  const c = clearance || EMPTY;
  return { collections: ids(c.pastq.collections), papers: ids(c.pastq.papers), books: ids(c.books) };
}

/* rel: a path relative to the repository root, using forward slashes, no leading slash. */
function isPublicPath(rel, { clearance = EMPTY, preview = false, sets } = {}) {
  if (typeof rel !== 'string') return false;
  const parts = rel.split('/').filter(Boolean);
  if (!parts.length || parts.some((p) => p.startsWith('.') || p === '..')) return false;
  const clean = parts.join('/');
  // Third-party licence notices ship with the bundled browser libraries.
  if (parts[0] === 'assets' && parts[1] === 'vendor' && parts.length === 3 && path.extname(clean).toLowerCase() === '.md') return true;
  if (DENY_EXT.has(path.extname(clean).toLowerCase())) return false;
  if (parts.length === 1) return PUBLIC_FILES.has(clean);
  if (PUBLIC_DIRS.has(parts[0])) return true;
  if (PUBLIC_LIB.has(clean)) return true;
  if (parts.length === 3 && PUBLIC_DATA_DIRS.has(`${parts[0]}/${parts[1]}`)) return path.extname(clean) === '.json';
  if (clean === FORMULAS_OFF) return true;
  const s = sets || clearedSets(clearance);
  if (clean.startsWith(`${LIBRARY_DIR}/`)) {
    // Built books are published per book: data/library/books/<book id>/...
    if (parts[2] === 'books' && parts.length > 3) return parts.length === 4 && parts[3] === 'index.json' ? true : s.books.has(parts[3]);
    return true;
  }
  if (clean.startsWith(`${LIBRARY_PREVIEW_DIR}/`)) return !!preview;
  if (parts[0] === 'data' && parts[1] === 'pastq') {
    if (PASTQ_CATALOGUES.has(clean)) return true;
    const m = parts.length === 3 && parts[2].match(/^([a-z0-9-]+)\.json$/);
    return !!m && s.collections.has(m[1]);
  }
  if (parts[0] === 'past-papers') {
    const m = parts.length === 2 && parts[1].match(/^([a-f0-9]{16,64})\.pdf$/);
    return !!m && s.papers.has(m[1]);
  }
  return false;
}

module.exports = { ROOT, CLEARANCE_FILE, PUBLIC_FILES, PUBLIC_DIRS, PUBLIC_LIB, PUBLIC_DATA_DIRS, DENY_EXT, LIBRARY_DIR, LIBRARY_PREVIEW_DIR, loadClearance, clearedSets, isPublicPath, validEntry };
