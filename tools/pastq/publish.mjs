#!/usr/bin/env node
/* Rebuild the public Past Questions files from the private hold.

   npm run pastq:publish            write data/pastq/ and past-papers/
   npm run pastq:publish -- --check report only, change nothing

   Source (private, gitignored):  private-content/eksu/public-hold/
     index.public.json     full catalogue as it was before withdrawal
     paper-library.json    full PDF catalogue
     <collection>.json     question files
     pdfs/<id>.pdf         original scans
   Output (public):  data/pastq/index.json, data/pastq/paper-library.json,
                     data/pastq/<cleared collection>.json, past-papers/<cleared id>.pdf

   Only items listed as cleared in content/publication/clearance.json (with a
   permission reference, approver and date) are copied. Anything already in the
   public folders that is not cleared is removed from them; the private
   originals are never touched. */
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { ROOT, loadClearance, clearedSets } = require("../../lib/publication.js");

const CHECK = process.argv.includes("--check");
const HOLD = path.join(ROOT, "private-content", "eksu", "public-hold");
const OUT = path.join(ROOT, "data", "pastq");
const PDF_OUT = path.join(ROOT, "past-papers");
const NOTICE = "Historical examination questions appear here only after the institution has given written permission to publish them. Explanations are written by Recalro. Recalro is not affiliated with or endorsed by any university.";

const readJSON = (f, fallback) => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch { return fallback; } };
const sets = clearedSets(loadClearance());
const today = new Date().toISOString().slice(0, 10);

const fullIndex = readJSON(path.join(HOLD, "index.public.json"), { institutions: [], courses: [], collections: [] });
const fullPapers = readJSON(path.join(HOLD, "paper-library.json"), { institution: "", papers: [] });

const collections = (fullIndex.collections || []).filter((c) => sets.collections.has(c.id));
const courseIds = new Set(collections.map((c) => c.course));
const courses = (fullIndex.courses || []).filter((c) => courseIds.has(c.id)).map((c) => ({
  ...c,
  collections: (c.collections || []).filter((id) => sets.collections.has(id)),
  sessions: collections.filter((x) => x.course === c.id).map((x) => x.session),
}));
const instIds = new Set(courses.map((c) => c.institution));
const index = {
  generatedAt: today,
  notice: NOTICE,
  scope: "public",
  institutions: (fullIndex.institutions || []).filter((i) => instIds.has(i.id)),
  courses,
  collections,
};
const papers = (fullPapers.papers || []).filter((p) => sets.papers.has(p.id));
const paperLibrary = { generatedAt: today, institution: papers.length ? fullPapers.institution : "", notice: NOTICE, papers, excluded: [] };

const missing = [];
for (const c of collections) if (!fs.existsSync(path.join(HOLD, `${c.id}.json`))) missing.push(`${c.id}.json`);
for (const p of papers) if (!fs.existsSync(path.join(HOLD, "pdfs", `${p.id}.pdf`))) missing.push(`pdfs/${p.id}.pdf`);

const stale = [
  ...(fs.existsSync(OUT) ? fs.readdirSync(OUT) : []).filter((f) => f.endsWith(".json") && !["index.json", "paper-library.json"].includes(f) && !sets.collections.has(f.slice(0, -5))).map((f) => path.join(OUT, f)),
  ...(fs.existsSync(PDF_OUT) ? fs.readdirSync(PDF_OUT) : []).filter((f) => !sets.papers.has(f.replace(/\.pdf$/, ""))).map((f) => path.join(PDF_OUT, f)),
];

console.log(`Cleared: ${collections.length} collection(s), ${papers.length} PDF paper(s). Held privately: ${(fullIndex.collections || []).length - collections.length} collection(s), ${(fullPapers.papers || []).length - papers.length} paper(s).`);
if (missing.length) { console.error(`Cleared but missing from the private hold:\n  ${missing.join("\n  ")}`); process.exit(1); }
if (CHECK) {
  if (stale.length) { console.error(`Not cleared but present in a public folder:\n  ${stale.map((f) => path.relative(ROOT, f)).join("\n  ")}`); process.exit(1); }
  process.exit(0);
}

fs.mkdirSync(OUT, { recursive: true });
fs.mkdirSync(PDF_OUT, { recursive: true });
// Remove uncleared public copies only. Originals stay in the private hold.
for (const f of stale) {
  const held = path.join(f.startsWith(PDF_OUT) ? path.join(HOLD, "pdfs") : HOLD, path.basename(f));
  if (!fs.existsSync(held)) fs.copyFileSync(f, held); // never lose the only copy
  fs.rmSync(f);
}
fs.writeFileSync(path.join(OUT, "index.json"), `${JSON.stringify(index, null, 1)}\n`);
fs.writeFileSync(path.join(OUT, "paper-library.json"), `${JSON.stringify(paperLibrary, null, 1)}\n`);
for (const c of collections) fs.copyFileSync(path.join(HOLD, `${c.id}.json`), path.join(OUT, `${c.id}.json`));
for (const p of papers) fs.copyFileSync(path.join(HOLD, "pdfs", `${p.id}.pdf`), path.join(PDF_OUT, `${p.id}.pdf`));
console.log("Public Past Questions files written.");
