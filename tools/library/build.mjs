#!/usr/bin/env node
/* Recalro library build: validates authored content in content/library and writes the
   files the app loads on demand.

   node tools/library/build.mjs            published content only  -> data/library/
   node tools/library/build.mjs --drafts   include unreviewed drafts -> data/library-preview/ (gitignored, local only)
   node tools/library/build.mjs --check    validate only, write nothing
   add --keep to write over the existing output instead of clearing the folder first

   Nothing reaches data/library unless its review state is "published" and every source it
   adapts is verified at the publisher (or by written permission) for commercial use,
   adaptation and AI-assisted processing. No dependencies. */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const pub = createRequire(import.meta.url)("../../lib/publication.js");

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const SRC = path.join(ROOT, "content/library");
const args = new Set(process.argv.slice(2));
const DRAFTS = args.has("--drafts");
const CHECK = args.has("--check");
const outAt = process.argv.indexOf("--out"); // tests build into a folder of their own; it is never cleared
const OUT = outAt > 0 ? path.resolve(process.argv[outAt + 1]) : path.join(ROOT, DRAFTS ? "data/library-preview" : "data/library");

import { REVIEW_STATES, reviewProblems } from "./review-lib.mjs";
import { loadFormulas, buildFormulas } from "./formulas.mjs";
export { REVIEW_STATES };
const VERIFIED = new Set(["verified-publisher", "permission-granted"]);
const ITEM_TYPES = new Set(["mcq", "truefalse", "numeric", "text"]);
const ITEM_USES = new Set(["check", "practice", "assess"]);
const BLOCK_TYPES = new Set(["intro", "prereq", "explain", "check", "worked", "practice", "assess", "revise", "visual"]);
// Interactive components implemented in app/viz.js. Simulations must state their model assumptions.
const VIZ_WIDGETS = new Set(["graph", "force-cart", "gear-train", "projectile", "sequence", "derivation", "formula", "timeline"]);
const VIZ_SIMULATIONS = new Set(["force-cart", "gear-train", "projectile"]);
const GRAPH_RESERVED = new Set(["x", "e", "pi", "sin", "cos", "tan", "exp", "ln", "log", "sqrt", "abs"]);
const VAULT_CATEGORIES = new Set(["formula", "law", "definition", "date", "principle", "constant", "unit"]);
const ID = /^[a-z0-9][a-z0-9.-]*[a-z0-9]$/;

const errors = [];
const warn = [];
const err = (file, msg) => errors.push(`${path.relative(ROOT, file)}: ${msg}`);
const readJson = (file) => { try { return JSON.parse(fs.readFileSync(file, "utf8")); } catch (e) { err(file, `invalid JSON (${e.message})`); return null; } };
const walk = (dir) => (fs.existsSync(dir) ? fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? walk(path.join(dir, d.name)) : d.name.endsWith(".json") ? [path.join(dir, d.name)] : [])) : []);
const str = (v) => typeof v === "string" && v.trim().length > 0;
const clip = (s, n) => String(s || "").replace(/\s+/g, " ").trim().slice(0, n);
const plain = (md) => String(md || "").replace(/\$\$?[^$]*\$\$?/g, " ").replace(/[#*_`>|]/g, " ").replace(/\[([^\]]+)\]\([^)]+\)/g, "$1");

/* ---------- load ---------- */
const subjectsFile = path.join(SRC, "subjects.json");
const sourcesFile = path.join(SRC, "sources.json");
const lexiconFile = path.join(SRC, "lexicon.json");
const subjectsDoc = readJson(subjectsFile) || { subjects: [] };
const sourcesDoc = readJson(sourcesFile) || { sources: [] };
const lexicon = fs.existsSync(lexiconFile) ? readJson(lexiconFile) || {} : {};
const pastqMapFile = path.join(SRC, "maps/pastq-concepts.json");
const pastqMap = fs.existsSync(pastqMapFile) ? readJson(pastqMapFile) || {} : {};
const topicFiles = walk(path.join(SRC, "topics"));
const courseFiles = walk(path.join(SRC, "courses"));
const BOOKS_SRC = path.join(SRC, "books");

/* ---------- sources ---------- */
const sources = new Map();
for (const s of sourcesDoc.sources || []) {
  if (!str(s.id) || !ID.test(s.id)) { err(sourcesFile, `source with invalid id ${JSON.stringify(s.id)}`); continue; }
  if (sources.has(s.id)) err(sourcesFile, `duplicate source id ${s.id}`);
  for (const f of ["title", "publisher", "url", "license", "licenseEvidenceUrl", "licenseCheckedOn", "verification", "use", "attribution"]) if (!str(s[f])) err(sourcesFile, `${s.id}: missing ${f}`);
  if (!Array.isArray(s.authors)) err(sourcesFile, `${s.id}: authors must be an array`);
  if (!/^https:\/\//.test(s.url || "")) err(sourcesFile, `${s.id}: url must be https`);
  if (!["link-only", "adapt", "host"].includes(s.use)) err(sourcesFile, `${s.id}: use must be link-only, adapt or host`);
  const p = s.permissions || {};
  for (const f of ["host", "display", "adapt", "commercial", "download", "aiProcessing"]) if (typeof p[f] !== "boolean") err(sourcesFile, `${s.id}: permissions.${f} must be true or false`);
  if (s.use !== "link-only" && !(VERIFIED.has(s.verification) && p.commercial && p.adapt && p.aiProcessing && (s.use !== "host" || p.host)))
    err(sourcesFile, `${s.id}: use "${s.use}" requires publisher-verified (or written) permission for commercial use, adaptation and AI processing`);
  sources.set(s.id, s);
}

/* ---------- subjects ---------- */
const subjects = new Map(), modules = new Map();
for (const s of subjectsDoc.subjects || []) {
  if (!ID.test(s.id || "")) { err(subjectsFile, `invalid subject id ${s.id}`); continue; }
  subjects.set(s.id, s);
  for (const m of s.modules || []) { if (!ID.test(m.id || "")) err(subjectsFile, `invalid module id ${m.id}`); modules.set(m.id, { ...m, subject: s.id }); }
}

/* ---------- topics ---------- */
const topics = new Map(), concepts = new Map(), allItemIds = new Set();
function validateItem(file, t, it) {
  if (!ID.test(it.id || "")) return err(file, `item with invalid id ${it.id}`);
  if (allItemIds.has(it.id)) err(file, `duplicate item id ${it.id}`);
  allItemIds.add(it.id);
  if (!ITEM_TYPES.has(it.type)) err(file, `${it.id}: unknown type ${it.type}`);
  if (!ITEM_USES.has(it.use)) err(file, `${it.id}: use must be check, practice or assess`);
  if (!str(it.prompt)) err(file, `${it.id}: missing prompt`);
  if (!str(it.explanation)) err(file, `${it.id}: missing explanation`);
  if (it.difficulty != null && !["easy", "medium", "hard"].includes(it.difficulty)) err(file, `${it.id}: difficulty must be easy, medium or hard`);
  if (!Array.isArray(it.concepts) || !it.concepts.length) err(file, `${it.id}: needs at least one concept`);
  for (const c of it.concepts || []) if (!t.concepts.some((x) => x.id === c)) err(file, `${it.id}: concept ${c} is not defined in this topic`);
  if (it.type === "mcq") {
    if (!Array.isArray(it.options) || it.options.length < 2 || it.options.length > 6) err(file, `${it.id}: mcq needs 2-6 options`);
    if (!Number.isInteger(it.answer) || it.answer < 0 || it.answer >= (it.options || []).length) err(file, `${it.id}: mcq answer must be an option index`);
    if (new Set(it.options || []).size !== (it.options || []).length) err(file, `${it.id}: duplicate options`);
  }
  if (it.type === "truefalse" && typeof it.answer !== "boolean") err(file, `${it.id}: truefalse answer must be true or false`);
  if (it.type === "numeric") {
    if (typeof it.answer !== "number" || !Number.isFinite(it.answer)) err(file, `${it.id}: numeric answer must be a number`);
    if (it.tolerance != null && !(it.tolerance >= 0)) err(file, `${it.id}: tolerance must be >= 0`);
  }
  if (it.type === "text" && (!Array.isArray(it.accept) || !it.accept.length)) err(file, `${it.id}: text items need accept[]`);
}
for (const file of topicFiles) {
  const t = readJson(file);
  if (!t) continue;
  if (t.schema !== "recalro.topic/1") err(file, `schema must be "recalro.topic/1"`);
  if (!ID.test(t.id || "")) { err(file, `invalid topic id ${t.id}`); continue; }
  if (topics.has(t.id)) err(file, `duplicate topic id ${t.id}`);
  if (!subjects.has(t.subject)) err(file, `unknown subject ${t.subject}`);
  const mod = modules.get(t.module);
  if (!mod || mod.subject !== t.subject) err(file, `module ${t.module} is not part of subject ${t.subject}`);
  for (const f of ["title", "summary"]) if (!str(t[f])) err(file, `missing ${f}`);
  if (!(t.estMinutes > 0)) err(file, `estMinutes must be positive`);
  for (const problem of reviewProblems(t)) err(file, problem);
  if (!Array.isArray(t.concepts) || !t.concepts.length) err(file, `needs concepts[]`);
  for (const c of t.concepts || []) {
    if (!ID.test(c.id || "") || !str(c.title) || !str(c.definition)) err(file, `concept ${c.id} needs id, title, definition`);
    if (concepts.has(c.id)) err(file, `concept ${c.id} also defined in ${concepts.get(c.id).topic}`);
    concepts.set(c.id, { ...c, topic: t.id });
  }
  for (const sid of t.sources || []) {
    const s = sources.get(sid);
    if (!s) err(file, `unknown source ${sid}`);
    else if (s.use === "link-only") err(file, `source ${sid} is link-only and cannot be adapted; list it under furtherReading`);
  }
  for (const sid of t.furtherReading || []) if (!sources.has(sid)) err(file, `unknown further-reading source ${sid}`);
  const items = t.items || [];
  for (const it of items) validateItem(file, t, it);
  const itemIds = new Set(items.map((i) => i.id));
  const blocks = t.lesson?.blocks || [];
  if (!blocks.length) err(file, `lesson.blocks is empty`);
  const stageSeen = new Set(blocks.map((b) => b.type));
  for (const need of ["intro", "explain", "check", "worked", "practice", "assess", "revise"]) if (!stageSeen.has(need)) err(file, `lesson is missing a "${need}" block`);
  for (const b of blocks) {
    if (!BLOCK_TYPES.has(b.type)) err(file, `unknown block type ${b.type}`);
    if (b.type === "check" && (!itemIds.has(b.item) || items.find((i) => i.id === b.item)?.use !== "check")) err(file, `check block must reference a check item (${b.item})`);
    if (b.type === "practice") for (const id of b.items || []) if (!itemIds.has(id)) err(file, `practice block references unknown item ${id}`);
    if (b.type === "explain" && !str(b.md)) err(file, `explain block needs md`);
    if (b.type === "worked" && !(str(b.problem) && Array.isArray(b.steps) && b.steps.length && str(b.answer))) err(file, `worked block needs problem, steps, answer`);
    if (b.type === "assess" && !(b.count > 0)) err(file, `assess block needs count`);
    if (b.type === "visual") {
      if (!VIZ_WIDGETS.has(b.widget)) err(file, `visual block: unknown widget ${b.widget} (known: ${[...VIZ_WIDGETS].join(", ")})`);
      if (!str(b.title)) err(file, `visual block needs a title`);
      if (!str(b.alt)) err(file, `visual block "${b.title}" needs alt: a text description for screen readers and reduced motion`);
      if (VIZ_SIMULATIONS.has(b.widget) && !(Array.isArray(b.assumptions) && b.assumptions.length)) err(file, `simulation "${b.title}" must list its model assumptions`);
      for (const tk of b.tasks || []) if (!str(tk.prompt) || (tk.when != null && (typeof tk.when !== "object" || Array.isArray(tk.when)))) err(file, `visual block "${b.title}": each task needs a prompt and an optional "when" object`);
      if (b.widget === "graph" && !(str(b.params?.fn) || (Array.isArray(b.params?.functions) && b.params.functions.every((f) => str(f.fn))))) err(file, `graph "${b.title}" needs params.fn or params.functions`);
      // The expression parser in app/viz.js resolves these names before slider values, so a slider with one of them would be silently ignored.
      if (b.widget === "graph") for (const s of b.params?.sliders || []) if (GRAPH_RESERVED.has(s.key)) err(file, `graph "${b.title}": slider key "${s.key}" is reserved by the expression parser; rename it`);
      if (b.widget === "sequence" && !(Array.isArray(b.params?.items) && b.params.items.length >= 3)) err(file, `sequence "${b.title}" needs at least 3 items`);
      if (b.widget === "derivation" && !(Array.isArray(b.params?.steps) && b.params.steps.every((x) => str(x.math)))) err(file, `derivation "${b.title}" needs steps with math`);
      if (b.widget === "formula" && !(str(b.params?.math) && Array.isArray(b.params?.terms) && b.params.terms.length)) err(file, `formula "${b.title}" needs math and terms`);
      if (b.widget === "timeline" && !(Array.isArray(b.params?.events) && b.params.events.length >= 2)) err(file, `timeline "${b.title}" needs at least 2 events`);
    }
  }
  const assessPool = items.filter((i) => i.use === "assess").length;
  const assess = blocks.find((b) => b.type === "assess");
  if (assess && assessPool < assess.count) err(file, `assessment asks for ${assess.count} items but only ${assessPool} have use "assess"`);
  const cardIds = new Set();
  for (const c of t.flashcards || []) {
    if (!ID.test(c.id || "") || !str(c.front) || !str(c.back)) err(file, `flashcard ${c.id} needs id, front, back`);
    if (!t.concepts.some((x) => x.id === c.concept)) err(file, `flashcard ${c.id}: unknown concept ${c.concept}`);
    cardIds.add(c.id);
  }
  for (const v of t.vault || []) {
    if (!ID.test(v.id || "") || !str(v.name) || !str(v.explanation)) err(file, `vault entry ${v.id} needs id, name, explanation`);
    if (!VAULT_CATEGORIES.has(v.category)) err(file, `vault entry ${v.id}: unknown category ${v.category}`);
  }
  topics.set(t.id, { ...t, file });
}
for (const t of topics.values()) {
  for (const p of t.prerequisites || []) if (typeof p !== "string" && !(p && str(p.title))) err(t.file, `prerequisite must be a topic id or {title}`);
  for (const p of t.prerequisites || []) if (typeof p === "string" && !topics.has(p)) err(t.file, `prerequisite ${p} is not a topic; use {"title": "..."} for topics not yet in the library`);
}

/* ---------- courses ---------- */
const courses = [];
for (const file of courseFiles) {
  const c = readJson(file);
  if (!c) continue;
  // Two kinds: an institution's course (code, outline official or inferred from past papers) and a
  // Recalro-designed course, which is not tied to any institution's syllabus.
  const kind = c.kind || "institution";
  if (!["institution", "recalro"].includes(kind)) err(file, `kind must be institution or recalro`);
  for (const f of kind === "recalro" ? ["id", "title", "subject", "description"] : ["id", "institution", "code", "title", "outlineSource"]) if (!str(c[f])) err(file, `missing ${f}`);
  if (kind === "institution" && !["official", "inferred-from-past-papers"].includes(c.outlineSource)) err(file, `outlineSource must be official or inferred-from-past-papers`);
  if (kind === "recalro" && c.institution) err(file, `a Recalro course must not name an institution; verify the syllabus and use kind "institution" instead`);
  if (kind === "recalro" && !subjects.has(c.subject)) err(file, `unknown subject ${c.subject}`);
  for (const u of c.units || []) {
    for (const tid of u.topics || []) if (!topics.has(tid)) err(file, `unit "${u.title}" references unknown topic ${tid}`);
    for (const pl of u.planned || []) if (!str(pl)) err(file, `unit "${u.title}" has an empty planned topic`);
  }
  c.kind = kind;
  courses.push(c);
}
for (const [key, target] of Object.entries(pastqMap.concepts || {})) if (target && !topics.has(target.topic)) err(pastqMapFile, `${key} maps to unknown topic ${target.topic}`);

/* ---------- books (hosted open textbooks) ----------
   content/library/books/<id>/book.json + one Markdown file per chapter. A book may be hosted only if
   its source is verified for hosting, adaptation, commercial use and AI processing (checked above for
   use "host"). The published build includes a book only when content/publication/clearance.json
   lists it under books.cleared with a permission reference, approver and date; the preview build
   includes every valid book. */
const clearedBooks = new Set(pub.loadClearance().books.map((b) => b.id));
const books = [];
const slug = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
for (const dir of fs.existsSync(BOOKS_SRC) ? fs.readdirSync(BOOKS_SRC, { withFileTypes: true }).filter((d) => d.isDirectory()) : []) {
  const file = path.join(BOOKS_SRC, dir.name, "book.json");
  if (!fs.existsSync(file)) { err(path.join(BOOKS_SRC, dir.name), "missing book.json"); continue; }
  const b = readJson(file);
  if (!b) continue;
  if (b.id !== dir.name || !ID.test(b.id)) err(file, `book id must match its folder name (${dir.name})`);
  for (const f of ["title", "source", "license", "licenseUrl", "sourceUrl", "attribution", "changes", "importedOn"]) if (!str(b[f])) err(file, `missing ${f}`);
  if (!Array.isArray(b.authors) || !b.authors.length) err(file, "authors must be a non-empty array");
  if (!subjects.has(b.subject)) err(file, `unknown subject ${b.subject}`);
  const s = sources.get(b.source);
  if (!s) err(file, `unknown source ${b.source}`);
  else if (s.use !== "host" || !VERIFIED.has(s.verification) || !s.permissions?.host) err(file, `source ${b.source} is not verified for hosting (use "host" with publisher-verified or written permission)`);
  else if (s.license !== b.license) err(file, `licence ${b.license} does not match source licence ${s.license}`);
  const seen = new Set();
  b.chapters = (b.chapters || []).map((ch) => {
    if (!str(ch.id) || !ID.test(ch.id) || seen.has(ch.id)) err(file, `chapter has a missing, invalid or duplicate id ${JSON.stringify(ch.id)}`);
    seen.add(ch.id);
    if (!str(ch.title)) err(file, `chapter ${ch.id}: missing title`);
    for (const tid of ch.topics || []) if (!topics.has(tid)) err(file, `chapter ${ch.id} links unknown topic ${tid}`);
    const mdFile = path.join(BOOKS_SRC, dir.name, ch.file || "");
    const md = str(ch.file) && fs.existsSync(mdFile) ? fs.readFileSync(mdFile, "utf8") : "";
    if (!md.trim()) err(file, `chapter ${ch.id}: chapter file ${ch.file} is missing or empty`);
    const leftover = md.match(/\\[a-zA-Z]+(?![a-zA-Z])/g)?.filter((m) => !/^\\(frac|sqrt|cdot|times|ldots|dots|land|lor|neg|to|in|leq|geq|neq|text|mathrm|alpha|beta|forall|exists|vee|wedge)$/.test(m));
    if (leftover?.length) err(mdFile, `unconverted LaTeX: ${[...new Set(leftover)].slice(0, 5).join(" ")}`);
    if (/<\/?[a-z][^>]*>/i.test(md.replace(/\$[^$]*\$/g, ""))) err(mdFile, "raw HTML is not allowed in chapter text");
    const sections = [...md.matchAll(/^## (.+)$/gm)].map((m) => ({ id: slug(m[1]), title: m[1].trim() }));
    return { ...ch, md, sections, words: plain(md).split(/\s+/).filter(Boolean).length };
  });
  if (!b.chapters.length) err(file, "a book needs at least one chapter");
  b.file = file;
  books.push(b);
}

/* ---------- formulas (Formula Quest) ---------- */
const quest = loadFormulas(SRC, { sources, topics });
for (const e of quest.errors) err(e.file, e.msg);

if (errors.length) {
  console.error(`Library build failed with ${errors.length} error(s):\n- ${errors.join("\n- ")}`);
  process.exit(1);
}

/* ---------- select & write ---------- */
const included = [...topics.values()].filter((t) => t.review.state !== "archived" && (DRAFTS || t.review.state === "published"));
const includedIds = new Set(included.map((t) => t.id));
const summary = (t) => ({
  id: t.id, title: t.title, summary: t.summary, subject: t.subject, module: t.module, level: t.level || "intro",
  estMinutes: t.estMinutes, aliases: t.aliases || [],
  prerequisites: (t.prerequisites || []).map((p) => (typeof p === "string" ? (includedIds.has(p) ? { topic: p } : { title: topics.get(p)?.title || p }) : { title: p.title })),
  concepts: t.concepts.map((c) => ({ id: c.id, title: c.title })),
  review: { state: t.review.state, version: t.review.version },
  counts: { items: (t.items || []).length, cards: (t.flashcards || []).length, vault: (t.vault || []).length, examples: (t.lesson.blocks || []).filter((b) => b.type === "worked").length },
});
const pastqIndexFile = path.join(ROOT, "data/pastq/index.json");
const pastqIndex = fs.existsSync(pastqIndexFile) ? JSON.parse(fs.readFileSync(pastqIndexFile, "utf8")) : { courses: [] };

const docs = [];
for (const t of included) {
  const subj = subjects.get(t.subject)?.title || t.subject;
  docs.push({ id: `topic:${t.id}`, kind: "lesson", topic: t.id, subject: t.subject, title: t.title, aliases: t.aliases || [], snippet: clip(t.summary, 200), text: clip(`${subj} ${t.summary} ${t.concepts.map((c) => `${c.title} ${c.definition}`).join(" ")} ${(t.keywords || []).join(" ")}`, 900) });
  for (const c of t.concepts) docs.push({ id: `concept:${c.id}`, kind: "concept", topic: t.id, subject: t.subject, title: c.title, aliases: c.aliases || [], snippet: clip(plain(c.definition), 220), text: clip(plain(c.definition), 500) });
  (t.lesson.blocks || []).forEach((b, i) => { if (b.type === "worked") docs.push({ id: `example:${t.id}:${i}`, kind: "example", topic: t.id, subject: t.subject, title: b.title || `Worked example: ${t.title}`, aliases: [], snippet: clip(plain(b.problem), 200), text: clip(plain(`${b.problem} ${b.formula || ""}`), 500), block: i }); });
  for (const v of t.vault || []) docs.push({ id: `vault:${v.id}`, kind: "formula", topic: t.id, subject: t.subject, title: v.name, aliases: v.aliases || [], snippet: clip(v.formula ? `${v.formula}` : plain(v.explanation), 200), text: clip(plain(`${v.explanation} ${(v.variables || []).map((x) => x.meaning).join(" ")}`), 500), vault: v.id, category: v.category, formula: v.formula || null });
  for (const it of (t.items || []).filter((x) => x.use === "practice")) docs.push({ id: `item:${it.id}`, kind: "practice", topic: t.id, subject: t.subject, title: clip(plain(it.prompt), 120), aliases: [], snippet: "", text: clip(plain(it.prompt), 300), item: it.id });
}
for (const c of courses) {
  const live = (c.units || []).reduce((n, u) => n + (u.topics || []).filter((id) => includedIds.has(id)).length, 0);
  if (!live) continue; // never list a course with no available lessons
  if (c.kind === "recalro") docs.push({ id: `course:${c.id}`, kind: "course", course: c.id, title: c.title, aliases: [c.title, ...(c.aliases || [])], snippet: `Recalro course · ${live} lesson${live === 1 ? "" : "s"} available`, text: clip(`${c.title} ${c.description} ${(c.units || []).map((u) => `${u.title} ${(u.planned || []).join(" ")}`).join(" ")}`, 900) });
  else docs.push({ id: `course:${c.id}`, kind: "course", course: c.id, title: `${c.code} · ${c.title}`, aliases: [c.code, c.code.replace(/\s+/g, "")], snippet: `${c.institutionName || c.institution.toUpperCase()} course`, text: clip(`${c.title} ${(c.units || []).map((u) => u.title).join(" ")}`, 600), code: c.code });
}
for (const pc of pastqIndex.courses || []) docs.push({ id: `pastq:${pc.id}`, kind: "pastq", pastqCourse: pc.id, title: `${pc.code} past questions`, aliases: [pc.code, pc.code.replace(/\s+/g, ""), `${pc.code} past questions`], snippet: `${pc.title} · ${pc.verifiedCount} verified questions`, text: clip(pc.title, 300), code: pc.code });
/* Verified chapter links are external further reading: searchable even when no Recalro lesson is published. */
for (const s of sources.values()) for (const ch of s.chapters || []) {
  if (!str(ch.title) || !/^https:\/\//.test(ch.url || "")) { err(sourcesFile, `${s.id}: chapter needs title and https url`); continue; }
  const t = includedIds.has(ch.topic) ? topics.get(ch.topic) : null; // never leak draft titles, aliases or keywords into published docs
  docs.push({ id: `chapter:${s.id}:${ch.topic}`, kind: "reading", source: s.id, topic: includedIds.has(ch.topic) ? ch.topic : null, subject: t?.subject || null, title: ch.title, aliases: t ? [t.title, ...(t.aliases || [])] : [String(ch.topic || "").split(".").pop().replace(/-/g, " ")].filter(Boolean), snippet: `${s.title} · ${s.publisher} · ${s.license} · external link`, text: clip(`${s.title} ${t ? `${t.title} ${(t.keywords || []).join(" ")}` : ""}`, 400), url: ch.url });
}
for (const s of sources.values()) docs.push({ id: `source:${s.id}`, kind: s.book && (DRAFTS || clearedBooks.has(s.book)) ? "book" : "reading", source: s.id, subject: s.subject || null, title: s.title, aliases: [], snippet: `${s.publisher} · ${s.license}${s.book && (DRAFTS || clearedBooks.has(s.book)) ? " · read in Recalro" : " · external link"}`, book: s.book && (DRAFTS || clearedBooks.has(s.book)) ? s.book : undefined, text: clip(`${s.title} ${(s.topics || []).join(" ")} ${s.subjectTitle || ""}`, 400) });

/* Formulas: a formula that is already a Knowledge Vault entry keeps that one search result. */
const formulas = buildFormulas(quest, { drafts: DRAFTS, pastqMap: pastqMap.formulas });
const formulaCount = Object.keys(formulas.index.formulas).length;
for (const d of formulas.docs) { const known = docs.find((x) => x.id === `vault:${d.quest}`); if (known) known.quest = d.quest; else docs.push(d); }

/* Hosted books: drafts build has every valid book; the published build only cleared ones. */
const includedBooks = books.filter((b) => DRAFTS || clearedBooks.has(b.id));
const liveTopics = (ids) => (ids || []).filter((id) => includedIds.has(id)); // never link a withheld lesson from a published chapter
const topicBooks = {};
for (const b of includedBooks) for (const ch of b.chapters) {
  const where = `${b.title}, chapter ${ch.n ?? ""}`.replace(/, chapter $/, "");
  docs.push({ id: `book:${b.id}:${ch.id}`, kind: "book", book: b.id, chapter: ch.id, subject: b.subject, title: ch.title, aliases: [], snippet: `${where} · ${b.license} · read in Recalro`, text: clip(plain(ch.md), 900) });
  for (const sec of ch.sections.filter((x) => !/^practice exercises$/i.test(x.title))) {
    const body = ch.md.split(/^## /m).find((p) => p.startsWith(`${sec.title}\n`)) || "";
    docs.push({ id: `book:${b.id}:${ch.id}#${sec.id}`, kind: "book", book: b.id, chapter: ch.id, section: sec.id, subject: b.subject, title: `${sec.title} — ${ch.title}`, aliases: [], snippet: `${where} · ${b.license}`, text: clip(plain(body), 600) });
  }
  for (const tid of liveTopics(ch.topics)) (topicBooks[tid] ||= []).push({ book: b.id, chapter: ch.id, title: ch.title, bookTitle: b.title });
}
const bookSummary = (b) => ({
  id: b.id, title: b.title, subtitle: b.subtitle || "", authors: b.authors, subject: b.subject, license: b.license, licenseUrl: b.licenseUrl,
  sourceUrl: b.sourceUrl, attribution: b.attribution, changes: b.changes,
  chapters: b.chapters.map((ch) => ({ id: ch.id, n: ch.n ?? null, title: ch.title, words: ch.words, minutes: Math.max(1, Math.round(ch.words / 200)), sections: ch.sections, topics: liveTopics(ch.topics) })),
});

if (errors.length) { console.error(`Library build failed with ${errors.length} error(s):\n- ${errors.join("\n- ")}`); process.exit(1); }

const index = {
  schema: "recalro.library-index/1",
  generatedAt: new Date().toISOString(),
  mode: DRAFTS ? "preview" : "published",
  notice: DRAFTS ? "Preview build: includes AI-drafted lessons that have not been academically reviewed." : "Published build: academically reviewed lessons only. Formulas marked beta were checked by AI, not by an academic.",
  subjects: [...subjects.values()].map((s) => ({ id: s.id, title: s.title, description: s.description || "", icon: s.icon || "book", modules: (s.modules || []).map((m) => ({ id: m.id, title: m.title, topics: included.filter((t) => t.module === m.id).sort((a, b) => (a.order || 0) - (b.order || 0)).map((t) => t.id) })) })),
  topics: Object.fromEntries(included.map((t) => [t.id, summary(t)])),
  concepts: Object.fromEntries([...concepts.entries()].filter(([, c]) => includedIds.has(c.topic)).map(([id, c]) => [id, { topic: c.topic, title: c.title }])),
  courses: courses.filter((c) => (c.units || []).some((u) => (u.topics || []).some((id) => includedIds.has(id)))).map((c) => ({ ...c, units: (c.units || []).map((u) => ({ title: u.title, topics: (u.topics || []).filter((id) => includedIds.has(id)), planned: [...(u.planned || []), ...(u.topics || []).filter((id) => !includedIds.has(id)).map((id) => topics.get(id)?.title || id)] })) })),
  topicCourses: Object.fromEntries([...includedIds].map((id) => [id, courses.filter((c) => (c.units || []).some((u) => (u.topics || []).includes(id))).map((c) => c.id)]).filter(([, v]) => v.length)),
  pastqConcepts: Object.fromEntries(Object.entries(pastqMap.concepts || {}).filter(([, v]) => v && includedIds.has(v.topic))),
  lexicon,
  formulas: formulaCount,
  books: includedBooks.map((b) => ({ id: b.id, title: b.title, subject: b.subject, license: b.license, chapters: b.chapters.length })),
  topicBooks,
};
const sourcesOut = { schema: "recalro.sources/1", sources: [...sources.values()] };

const report = `${formulaCount} of ${quest.formulas.size} formula(s), ${included.length} topic(s) [${DRAFTS ? "preview" : "published only"}], ${docs.length} search docs, ${sources.size} sources, ${courses.length} course map(s), ${includedBooks.length} book(s). ${topics.size - included.length} topic(s) and ${books.length - includedBooks.length} book(s) withheld (not published or not cleared).`;
if (CHECK) { console.log(`Library OK: ${report}`); process.exit(0); }
if (!args.has("--keep") && outAt < 0) fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(path.join(OUT, "topics"), { recursive: true });
fs.writeFileSync(path.join(OUT, "index.json"), JSON.stringify(index));
fs.writeFileSync(path.join(OUT, "search.json"), JSON.stringify({ schema: "recalro.search-docs/1", docs }));
fs.writeFileSync(path.join(OUT, "sources.json"), JSON.stringify(sourcesOut));
for (const t of included) {
  const { file, ...rest } = t;
  fs.writeFileSync(path.join(OUT, "topics", `${t.id}.json`), JSON.stringify(rest));
}
if (formulaCount) {
  fs.mkdirSync(path.join(OUT, "formulas"), { recursive: true });
  fs.writeFileSync(path.join(OUT, "formulas", "index.json"), JSON.stringify(formulas.index));
  fs.writeFileSync(path.join(OUT, "formulas", "book.json"), JSON.stringify(formulas.book));
  for (const [id, b] of formulas.bundles) fs.writeFileSync(path.join(OUT, "formulas", `${id}.json`), JSON.stringify(b));
}
fs.mkdirSync(path.join(OUT, "books"), { recursive: true });
fs.writeFileSync(path.join(OUT, "books", "index.json"), JSON.stringify({ schema: "recalro.books/1", books: includedBooks.map(bookSummary) }));
for (const b of includedBooks) {
  fs.mkdirSync(path.join(OUT, "books", b.id), { recursive: true });
  b.chapters.forEach((ch, i) => {
    const near = (c) => (c ? { id: c.id, n: c.n ?? null, title: c.title } : null);
    fs.writeFileSync(path.join(OUT, "books", b.id, `${ch.id}.json`), JSON.stringify({
      schema: "recalro.book-chapter/1", book: b.id, id: ch.id, n: ch.n ?? null, title: ch.title, md: ch.md, sections: ch.sections,
      topics: liveTopics(ch.topics), prev: near(b.chapters[i - 1]), next: near(b.chapters[i + 1]),
    }));
  });
}
console.log(`Library written to ${path.relative(ROOT, OUT)}: ${report}`);
for (const w of warn) console.warn(`warning: ${w}`);
