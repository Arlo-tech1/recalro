#!/usr/bin/env node
/* Assemble the production site in dist/ and prove it contains nothing private.

   npm run build:public   (Vercel runs this too: see vercel.json)

   1. Copy: walk the repository and copy only files that lib/publication.js
      allows (allow-list + publication-state filter, no preview build).
   2. Audit: re-read what was copied and fail the build if anything
      unpublished is present: draft or unreviewed library topics, uncleared
      books, uncleared past questions or PDFs, search entries pointing at
      unpublished topics, private folders, credentials.
   The audit does not trust step 1; it checks the output itself. */
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const pub = require("../lib/publication.js");
const ROOT = pub.ROOT;
// --out <dir> builds somewhere else (used by tests); it must be inside the project.
const outArg = process.argv.indexOf("--out");
const DIST = outArg > 0 ? path.resolve(ROOT, process.argv[outArg + 1] || "") : path.join(ROOT, "dist");
if (DIST === ROOT || !DIST.startsWith(ROOT + path.sep)) { console.error("Output must be a folder inside the project."); process.exit(1); }
const sets = pub.clearedSets(pub.loadClearance());
const SKIP_DIRS = new Set([".git", "node_modules", "dist", "public", "the-pdf", "private-content", "Recalro-EKSU-Materials", "content", "docs", "tests", "tools", "design", "supabase", "api", path.relative(ROOT, DIST).split(path.sep).join("/")]);

/* ---------- 1. Copy ---------- */
fs.rmSync(DIST, { recursive: true, force: true });
let copied = 0, bytes = 0;
(function walk(dir) {
  let entries;
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch (e) { if (e.code === "ENOENT") return; throw e; } // a folder removed mid-walk
  for (const ent of entries) {
    const abs = path.join(dir, ent.name);
    const rel = path.relative(ROOT, abs).split(path.sep).join("/");
    if (ent.isDirectory()) { if (!SKIP_DIRS.has(rel) && !ent.name.startsWith(".")) walk(abs); continue; }
    if (!ent.isFile() || !pub.isPublicPath(rel, { sets, preview: false })) continue;
    const out = path.join(DIST, rel);
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.copyFileSync(abs, out);
    copied++; bytes += fs.statSync(abs).size;
  }
})(ROOT);

/* ---------- 2. Audit ---------- */
const problems = [];
const files = [];
(function list(dir) { if (!fs.existsSync(dir)) return; for (const e of fs.readdirSync(dir, { withFileTypes: true })) { const a = path.join(dir, e.name); e.isDirectory() ? list(a) : files.push(path.relative(DIST, a).split(path.sep).join("/")); } })(DIST);
const readJSON = (rel) => { try { return JSON.parse(fs.readFileSync(path.join(DIST, rel), "utf8")); } catch (e) { problems.push(`${rel}: unreadable JSON (${e.message})`); return null; } };

for (const rel of files) {
  if (!pub.isPublicPath(rel, { sets, preview: false })) problems.push(`${rel}: not allowed by the publication rules`);
  if (/(^|\/)\.env|\.pem$|\.key$|service[-_]?role/i.test(rel)) problems.push(`${rel}: looks like a credentials file`);
  if (rel.startsWith("data/library-preview/")) problems.push(`${rel}: draft preview build must never be deployed`);
}

// Library: every topic file and index entry must be published; search may only point at published topics.
const libIndex = fs.existsSync(path.join(DIST, "data/library/index.json")) ? readJSON("data/library/index.json") : null;
const publishedTopics = new Set();
if (libIndex) {
  for (const [id, t] of Object.entries(libIndex.topics || {})) {
    if (t.review?.state !== "published") problems.push(`library index: topic ${id} is "${t.review?.state}", not published`);
    else publishedTopics.add(id);
  }
}
for (const rel of files.filter((f) => f.startsWith("data/library/topics/") && f.endsWith(".json"))) {
  const t = readJSON(rel);
  if (t && t.review?.state !== "published") problems.push(`${rel}: review state "${t.review?.state}" is not published`);
  if (t && !publishedTopics.has(t.id)) problems.push(`${rel}: topic ${t.id} is not in the published index`);
}
if (files.includes("data/library/search.json")) {
  const s = readJSON("data/library/search.json");
  for (const d of s?.docs || []) {
    const topic = d.topic || (d.id?.startsWith("topic:") ? d.id.slice(6) : null);
    if (topic && !publishedTopics.has(topic) && d.kind !== "reading") problems.push(`search index: entry ${d.id} points at unpublished topic ${topic}`);
    if (d.book && !sets.books.has(d.book)) problems.push(`search index: entry ${d.id} points at uncleared book ${d.book}`);
  }
}
// Formulas: only published or beta ones (beta exists for formulas only, never lessons or books), in the index, the path files and the count the app reads.
let formulaCount = 0;
const publishedFormulas = new Set();
const BOOK = "data/library/formulas/book.json";
for (const rel of files.filter((f) => f.startsWith("data/library/formulas/") && f !== BOOK)) {
  const doc = readJSON(rel);
  const list = !doc ? [] : Array.isArray(doc.formulas) ? doc.formulas : Object.values(doc.formulas || {});
  if (rel.endsWith("/index.json")) formulaCount = list.length;
  for (const f of list) if (["published", "beta"].includes(f.review?.state)) publishedFormulas.add(f.id); else problems.push(`${rel}: formula ${f.id} is "${f.review?.state}", not published or beta`);
}
// The Formula Book file is keyed by formula id and holds no review record, so check its ids against the published ones.
if (files.includes(BOOK)) for (const id of Object.keys(readJSON(BOOK)?.formulas || {})) if (!publishedFormulas.has(id)) problems.push(`${BOOK}: formula ${id} is not published`);
if (libIndex && (libIndex.formulas || 0) !== formulaCount) problems.push(`library index: says ${libIndex.formulas} formula(s), found ${formulaCount}`);
if (files.includes("data/library/search.json")) for (const d of readJSON("data/library/search.json")?.docs || []) if (d.quest && !publishedFormulas.has(d.quest)) problems.push(`search index: entry ${d.id} points at unpublished formula ${d.quest}`);
// The switch-off list: a broken file or a mistyped id must stop the release, not be ignored.
const OFF = "data/formulas-off.json";
if (!files.includes(OFF)) problems.push(`${OFF} is missing`);
else {
  const o = readJSON(OFF);
  if (o && (typeof o.all !== "boolean" || !Array.isArray(o.off))) problems.push(`${OFF}: needs "all" (true or false) and "off" (a list)`);
  else for (const x of o?.off || []) { const id = typeof x === "string" ? x : x?.id; if (!publishedFormulas.has(id)) problems.push(`${OFF}: no live formula is called "${id}"`); }
}
for (const rel of files.filter((f) => f.startsWith("data/library/books/") && f.split("/").length > 4)) {
  const book = rel.split("/")[3];
  if (!sets.books.has(book)) problems.push(`${rel}: book ${book} is not cleared for publication`);
}
if (files.includes("data/library/books/index.json")) {
  const b = readJSON("data/library/books/index.json");
  for (const book of b?.books || []) if (!sets.books.has(book.id)) problems.push(`books index lists uncleared book ${book.id}`);
}

// Past questions: catalogues may list cleared items only; no other question or PDF files.
if (files.includes("data/pastq/index.json")) {
  const ix = readJSON("data/pastq/index.json");
  for (const c of ix?.collections || []) if (!sets.collections.has(c.id)) problems.push(`past questions index lists uncleared collection ${c.id}`);
}
if (files.includes("data/pastq/paper-library.json")) {
  const pl = readJSON("data/pastq/paper-library.json");
  for (const p of pl?.papers || []) if (!sets.papers.has(p.id)) problems.push(`paper library lists uncleared paper ${p.id} (${p.code})`);
}

const summary = `${path.relative(ROOT, DIST)}/: ${copied} files, ${(bytes / 1048576).toFixed(1)} MB. Published topics: ${publishedTopics.size}. Published formulas: ${formulaCount}. Cleared: ${sets.collections.size} past-question collection(s), ${sets.papers.size} PDF(s), ${sets.books.size} book(s).`;
if (problems.length) {
  console.error(`Public build REFUSED: ${problems.length} problem(s)\n  ${problems.slice(0, 50).join("\n  ")}`);
  fs.rmSync(DIST, { recursive: true, force: true });
  process.exit(1);
}
console.log(`Public build OK. ${summary}`);
