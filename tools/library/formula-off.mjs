#!/usr/bin/env node
/* Take a formula away from students at once, or bring it back.

   npm run formula:off -- <formula-id> --why "Wrong unit in the worked example"
   npm run formula:on  -- <formula-id>
   npm run formula:off -- all            close the whole of Formula Quest
   npm run formula:on  -- all
   npm run formula:off -- list

   It edits data/formulas-off.json. Commit and push that one file (or edit it on the
   GitHub website) and the formula leaves every path, challenge, exam, search result and
   the Formula Book. Students keep their progress. The library does not need rebuilding. */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../.."), FILE = path.join(ROOT, "data/formulas-off.json");
const [mode, id, ...rest] = process.argv.slice(2), why = rest[rest.indexOf("--why") + 1];
const die = (m) => { console.error(m); process.exit(1); };
const doc = JSON.parse(fs.readFileSync(FILE, "utf8")), idOf = (x) => (typeof x === "string" ? x : x.id);
if (!["off", "on"].includes(mode) || !id) die("Say off or on, then a formula id, all, or list. For example: npm run formula:off -- physics.vault.newton2 --why \"...\"");
if (id === "list") { console.log(doc.all ? "Formula Quest is closed to everyone." : doc.off.length ? doc.off.map((x) => `${idOf(x)}  ${x.why || ""}`).join("\n") : "Nothing is switched off."); process.exit(0); }
if (id === "all") doc.all = mode === "off";
else {
  const live = JSON.parse(fs.readFileSync(path.join(ROOT, "data/library/formulas/index.json"), "utf8")).formulas;
  if (!live[id]) { const near = Object.values(live).filter((f) => f.id.includes(id) || f.name.toLowerCase().includes(id.toLowerCase())).slice(0, 8); die(`No live formula is called "${id}".${near.length ? ` Did you mean:\n${near.map((f) => `  ${f.id}  (${f.name})`).join("\n")}` : ""}`); }
  if (mode === "on" && !doc.off.some((x) => idOf(x) === id)) die(`${id} isn't switched off.`);
  doc.off = doc.off.filter((x) => idOf(x) !== id);
  if (mode === "off") doc.off.push({ id, at: new Date().toISOString().slice(0, 10), ...(rest.includes("--why") && why ? { why } : {}) });
}
fs.writeFileSync(FILE, `${JSON.stringify(doc, null, 1)}\n`);
console.log(`${id === "all" ? "Formula Quest" : id} is now switched ${mode}. Commit and push data/formulas-off.json to make it live.`);
if (mode === "off") console.log(`If the leaderboard is running, also stop it asking about ${id === "all" ? "formulas" : "this formula"}. In the Supabase SQL Editor run:\n  update recalro_private.ranked_bank set active=false${id === "all" ? "" : ` where formula_id='${id}'`};`);
else console.log("If the leaderboard is running, bring its questions back by making and running a new question file: node tools/library/leaderboard-bank.mjs --out ../leaderboards-questions.sql");
