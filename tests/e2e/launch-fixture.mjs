/* TEST FIXTURE. Pretends some paths are published so that launch can be rehearsed:  node tests/e2e/launch-fixture.mjs <throwaway copy> mechanics algebra
   It changes nothing in content/ and writes no approval. It refuses to run on a git checkout, so its output can't be committed or deployed. */
import fs from "node:fs"; import path from "node:path";
import { loadFormulas, buildFormulas } from "../../tools/library/formulas.mjs";
const [, , dir, ...ids] = process.argv, copy = path.resolve(dir || "");
if (!dir || !ids.length || fs.existsSync(path.join(copy, ".git")) || !fs.existsSync(path.join(copy, "index.html"))) { console.error("Give a throwaway copy (not a git checkout) and at least one path id."); process.exit(1); }
const all = loadFormulas(path.join(copy, "content/library")), open = new Set(all.paths.filter((p) => ids.includes(p.id)).flatMap((p) => p.units.flatMap((u) => u.formulas)));
const formulas = new Map([...all.formulas].map(([id, f]) => [id, open.has(id) ? { ...f, review: { ...f.review, state: "published" } } : f]));
const out = buildFormulas({ formulas, paths: all.paths }), to = path.join(copy, "data/library/formulas");
fs.mkdirSync(to, { recursive: true });
fs.writeFileSync(path.join(to, "index.json"), JSON.stringify(out.index)); fs.writeFileSync(path.join(to, "book.json"), JSON.stringify(out.book));
for (const [id, b] of out.bundles) fs.writeFileSync(path.join(to, `${id}.json`), JSON.stringify(b));
// The real build records the count here, and the app looks at it first.
const idx = path.join(copy, "data/library/index.json"), j = JSON.parse(fs.readFileSync(idx, "utf8")); j.formulas = Object.keys(out.index.formulas).length; fs.writeFileSync(idx, JSON.stringify(j));
console.log(`Rehearsal copy: ${Object.keys(out.index.formulas).length} formulas in ${out.index.paths.length} paths: ${out.index.paths.map((p) => p.id).join(", ")}`);
