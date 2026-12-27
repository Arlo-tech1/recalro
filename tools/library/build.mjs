#!/usr/bin/env node
/* Recalro library build: validates authored content in content/library and writes the
   files the app loads on demand.

   node tools/library/build.mjs            published content only  -> data/library/
   node tools/library/build.mjs --drafts   include unreviewed drafts -> data/library-preview/ (gitignored, local only)
   node tools/library/build.mjs --check    validate only, write nothing

   Nothing reaches data/library unless its review state is "published" and every source it
   adapts is verified at the publisher (or by written permission) for commercial use,
   adaptation and AI-assisted processing. No dependencies. */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const SRC = path.join(ROOT, "content/library");
const args = new Set(process.argv.slice(2));
const DRAFTS = args.has("--drafts");
const CHECK = args.has("--check");
const OUT = path.join(ROOT, DRAFTS ? "data/library-preview" : "data/library");

export const REVIEW_STATES = ["ai-draft", "awaiting-review", "verified", "approved", "published", "archived"];
const VERIFIED = new Set(["verified-publisher", "permission-granted"]);
const ITEM_TYPES = new Set(["mcq", "truefalse", "numeric", "text"]);
const ITEM_USES = new Set(["check", "practice", "assess"]);
const BLOCK_TYPES = new Set(["intro", "prereq", "explain", "check", "worked", "practice", "assess", "revise"]);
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
  if (!t.review || !REVIEW_STATES.includes(t.review.state)) err(file, `review.state must be one of ${REVIEW_STATES.join(", ")}`);
  if (t.review?.state === "published" && !(str(t.review.reviewedBy) && str(t.review.reviewedAt))) err(file, `published content needs review.reviewedBy and review.reviewedAt`);
  if (["verified", "approved", "published"].includes(t.review?.state) && !str(t.review.reviewedBy)) err(file, `state ${t.review.state} needs a named human reviewer`);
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
  for (const f of ["id", "institution", "code", "title", "outlineSource"]) if (!str(c[f])) err(file, `missing ${f}`);
  if (!["official", "inferred-from-past-papers"].includes(c.outlineSource)) err(file, `outlineSource must be official or inferred-from-past-papers`);
  for (const u of c.units || []) for (const tid of u.topics || []) if (!topics.has(tid)) err(file, `unit "${u.title}" references unknown topic ${tid}`);
  courses.push(c);
}
for (const [key, target] of Object.entries(pastqMap.concepts || {})) if (target && !topics.has(target.topic)) err(pastqMapFile, `${key} maps to unknown topic ${target.topic}`);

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
  review: { state: t.review.state },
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
for (const c of courses) docs.push({ id: `course:${c.id}`, kind: "course", course: c.id, title: `${c.code} · ${c.title}`, aliases: [c.code, c.code.replace(/\s+/g, "")], snippet: `${c.institutionName || c.institution.toUpperCase()} course`, text: clip(`${c.title} ${(c.units || []).map((u) => u.title).join(" ")}`, 600), code: c.code });
for (const pc of pastqIndex.courses || []) docs.push({ id: `pastq:${pc.id}`, kind: "pastq", pastqCourse: pc.id, title: `${pc.code} past questions`, aliases: [pc.code, pc.code.replace(/\s+/g, ""), `${pc.code} past questions`], snippet: `${pc.title} · ${pc.verifiedCount} verified questions`, text: clip(pc.title, 300), code: pc.code });
/* Verified chapter links are external further reading: searchable even when no Recalro lesson is published. */
for (const s of sources.values()) for (const ch of s.chapters || []) {
  if (!str(ch.title) || !/^https:\/\//.test(ch.url || "")) { err(sourcesFile, `${s.id}: chapter needs title and https url`); continue; }
  const t = topics.get(ch.topic);
  docs.push({ id: `chapter:${s.id}:${ch.topic}`, kind: "reading", source: s.id, topic: includedIds.has(ch.topic) ? ch.topic : null, subject: t?.subject || null, title: ch.title, aliases: t ? [t.title, ...(t.aliases || [])] : [String(ch.topic || "").split(".").pop().replace(/-/g, " ")].filter(Boolean), snippet: `${s.title} · ${s.publisher} · ${s.license} · external link`, text: clip(`${s.title} ${t ? `${t.title} ${(t.keywords || []).join(" ")}` : ""}`, 400), url: ch.url });
}
for (const s of sources.values()) docs.push({ id: `source:${s.id}`, kind: "reading", source: s.id, subject: s.subject || null, title: s.title, aliases: [], snippet: `${s.publisher} · ${s.license}${s.use === "link-only" ? " · external link" : ""}`, text: clip(`${s.title} ${(s.topics || []).join(" ")} ${s.subjectTitle || ""}`, 400) });

if (errors.length) { console.error(`Library build failed with ${errors.length} error(s):\n- ${errors.join("\n- ")}`); process.exit(1); }

const index = {
  schema: "recalro.library-index/1",
  generatedAt: new Date().toISOString(),
  mode: DRAFTS ? "preview" : "published",
  notice: DRAFTS ? "Preview build: includes AI-drafted lessons that have not been academically reviewed." : "Published build: academically reviewed content only.",
  subjects: [...subjects.values()].map((s) => ({ id: s.id, title: s.title, description: s.description || "", icon: s.icon || "book", modules: (s.modules || []).map((m) => ({ id: m.id, title: m.title, topics: included.filter((t) => t.module === m.id).sort((a, b) => (a.order || 0) - (b.order || 0)).map((t) => t.id) })) })),
  topics: Object.fromEntries(included.map((t) => [t.id, summary(t)])),
  concepts: Object.fromEntries([...concepts.entries()].filter(([, c]) => includedIds.has(c.topic)).map(([id, c]) => [id, { topic: c.topic, title: c.title }])),
  courses: courses.map((c) => ({ ...c, units: (c.units || []).map((u) => ({ title: u.title, topics: (u.topics || []).filter((id) => includedIds.has(id)) })) })),
  pastqConcepts: Object.fromEntries(Object.entries(pastqMap.concepts || {}).filter(([, v]) => v && includedIds.has(v.topic))),
  lexicon,
};
const sourcesOut = { schema: "recalro.sources/1", sources: [...sources.values()] };

const report = `${included.length} topic(s) [${DRAFTS ? "preview" : "published only"}], ${docs.length} search docs, ${sources.size} sources, ${courses.length} course map(s). ${topics.size - included.length} topic(s) withheld (not published).`;
if (CHECK) { console.log(`Library OK: ${report}`); process.exit(0); }
fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(path.join(OUT, "topics"), { recursive: true });
fs.writeFileSync(path.join(OUT, "index.json"), JSON.stringify(index));
fs.writeFileSync(path.join(OUT, "search.json"), JSON.stringify({ schema: "recalro.search-docs/1", docs }));
fs.writeFileSync(path.join(OUT, "sources.json"), JSON.stringify(sourcesOut));
for (const t of included) {
  const { file, ...rest } = t;
  fs.writeFileSync(path.join(OUT, "topics", `${t.id}.json`), JSON.stringify(rest));
}
console.log(`Library written to ${path.relative(ROOT, OUT)}: ${report}`);
for (const w of warn) console.warn(`warning: ${w}`);
