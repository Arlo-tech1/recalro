#!/usr/bin/env node
/* Academic review workflow for Recalro lessons and Formula Quest formulas.
   Use a lesson topic id or a formula id (for example physics.vault.newton2).

   npm run review -- list [--state awaiting-review]
   npm run review -- sheet <topic-id>                       write a printable review sheet (Markdown)
   npm run review -- submit <topic-id> --by "Name"           ai-draft / corrections-required -> awaiting-review
   npm run review -- verify <topic-id> --reviewer "Dr Name" --checklist accuracy=pass,clarity=pass,... [--note "..."]
                                                             all pass (or n/a) -> academically-verified; any fail -> corrections-required
   npm run review -- corrections <topic-id> --reviewer "Dr Name" --note "What to fix"
   npm run review -- approve <topic-id> --by "Owner name"    academically-verified -> approved-for-publication
   npm run review -- publish <topic-id> --by "Owner name" --confirm
                                                             approved-for-publication -> published (then npm run library:build)
   npm run review -- beta <formula-id|--all> --by "Owner" --checks structure,worked,questions,marking,demonstration,reading --confirm
                                                             release formulas publicly as beta: checked by AI, NOT academically reviewed
   npm run review -- bump <topic-id> --by "Name" --note "What changed"
                                                             record an edit: version +1; a verified lesson goes back to awaiting-review

   Every step appends to review.history with who, when, the content version and a
   hash of the content, so a later edit can never ride on an earlier review. AI
   drafts are never published automatically: publishing needs a named academic
   reviewer, a passed checklist and the owner's explicit --confirm. Beta is a separate
   state for formulas only. It never names a reviewer, and the app labels it as unreviewed.
   To take a formula down in a hurry, use tools/library/formula-off.mjs instead. */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { REVIEW_STATES, STATE_LABELS, TRANSITIONS, CHECKLIST, CHECK_KEYS, contentHash, lastVerification, reviewProblems, BETA_CHECKS } from "./review-lib.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const FOLDERS = ["content/library/topics", "content/library/formulas"].map((d) => path.join(ROOT, d));
const SHEETS = path.join(ROOT, "content/library/review-sheets");
const [cmd, id, ...rest] = process.argv.slice(2);
const opt = (name) => { const i = rest.indexOf(`--${name}`); return i >= 0 ? rest[i + 1] : undefined; };
const flag = (name) => rest.includes(`--${name}`);
const today = () => new Date().toISOString().slice(0, 10);
const die = (msg) => { console.error(msg); process.exit(1); };

const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? walk(path.join(dir, d.name)) : d.name.endsWith(".json") ? [path.join(dir, d.name)] : []));
const all = () => FOLDERS.filter((d) => fs.existsSync(d)).flatMap(walk).map((file) => ({ file, t: JSON.parse(fs.readFileSync(file, "utf8")) }));
function find(topicId) {
  if (!topicId) die("Give a topic id. See: npm run review -- list");
  const hit = all().find((x) => x.t.id === topicId);
  return hit || die(`No lesson or formula ${topicId}`);
}
const save = ({ file, t }) => fs.writeFileSync(file, `${JSON.stringify(t, null, 1)}\n`);
function move({ file, t }, to, entry) {
  const from = t.review.state;
  if (!(TRANSITIONS[from] || []).includes(to)) die(`Cannot move ${t.id} from "${from}" to "${to}". Allowed: ${(TRANSITIONS[from] || []).join(", ") || "none"}`);
  if (!entry.by || !String(entry.by).trim()) die("Say who is making this change (--by or --reviewer).");
  t.review.state = to;
  t.review.history = t.review.history || [];
  t.review.history.push({ state: to, by: entry.by, at: today(), version: t.review.version, contentHash: contentHash(t), ...(entry.checklist ? { checklist: entry.checklist } : {}), ...(entry.note ? { note: entry.note } : {}) });
  const problems = reviewProblems(t);
  if (problems.length) die(`Refused: ${problems.join("; ")}`);
  save({ file, t });
  console.log(`${t.id}: ${STATE_LABELS[from]} -> ${STATE_LABELS[to]} (version ${t.review.version}, by ${entry.by})`);
}

if (!cmd || cmd === "help") { console.log(fs.readFileSync(fileURLToPath(import.meta.url), "utf8").split("*/")[0]); process.exit(0); }

if (cmd === "list") {
  const want = opt("state") || (id && id.startsWith("--") ? undefined : id);
  if (want && !REVIEW_STATES.includes(want)) die(`Unknown state ${want}`);
  const rows = all().map(({ t }) => ({ id: t.id, state: t.review.state, v: t.review.version, edited: lastVerification(t) && lastVerification(t).contentHash !== contentHash(t) })).filter((r) => !want || r.state === want);
  const counts = Object.fromEntries(REVIEW_STATES.map((s) => [s, rows.filter((r) => r.state === s).length]).filter(([, n]) => n));
  for (const r of rows.sort((a, b) => a.id.localeCompare(b.id))) console.log(`${r.state.padEnd(26)} v${String(r.v).padEnd(3)} ${r.id}${r.edited ? "  (edited since verification)" : ""}`);
  console.log(`\n${rows.length} item(s): ${Object.entries(counts).map(([s, n]) => `${n} ${STATE_LABELS[s].toLowerCase()}`).join(", ")}`);
  process.exit(0);
}

if (cmd === "beta") {
  if (!flag("confirm")) die("This shows the formula to every student, labelled as not academically reviewed. Re-run with --confirm once the owner has approved it.");
  const passed = (opt("checks") || "").split(",").map((x) => x.trim()), missing = Object.keys(BETA_CHECKS).filter((k) => !passed.includes(k));
  if (missing.length) die(`Not every check is recorded as passed. Missing: ${missing.join(", ")}`);
  const list = id === "--all" || flag("all") ? all().filter(({ t }) => t.schema === "recalro.formula/1" && ["ai-draft", "awaiting-review"].includes(t.review.state)) : [find(id)];
  for (const h of list) {
    if (h.t.schema !== "recalro.formula/1") die(`${h.t.id} is a lesson. Only formulas can be released as beta.`);
    h.t.review.beta = { authorisedBy: opt("by"), at: today(), version: h.t.review.version, contentHash: contentHash(h.t), checks: Object.fromEntries(Object.keys(BETA_CHECKS).map((k) => [k, "pass"])) };
    move(h, "beta", { by: opt("by"), note: opt("note") || "Released as beta after AI and automated checks. Not academically reviewed." });
  }
  console.log(`${list.length} formula(s) released as beta. Now run: npm run library:build`);
  process.exit(0);
}

const hit = find(id);
const { t } = hit;

if (cmd === "sheet" && t.schema === "recalro.formula/1") {
  const { formulaSheet } = await import("./formula-sheet.mjs");
  fs.mkdirSync(SHEETS, { recursive: true });
  const out = path.join(SHEETS, `${t.id}.v${t.review.version}.md`);
  fs.writeFileSync(out, `${formulaSheet(t, today())}\n`);
  console.log(`Review sheet written: ${path.relative(ROOT, out)}`);
  process.exit(0);
}

if (cmd === "sheet") {
  const items = t.items || [];
  const letter = (i) => "ABCDEF"[i];
  const ans = (it) => it.type === "mcq" ? `${letter(it.answer)}. ${it.options[it.answer]}` : it.type === "truefalse" ? String(it.answer) : it.type === "numeric" ? `${it.answer}${it.unit ? ` ${it.unit}` : ""}${it.tolerance != null ? ` (± ${it.tolerance})` : " (± 1%)"}` : (it.accept || []).join(" / ");
  const blockMd = (b) => {
    if (b.type === "intro") return `### Introduction\n\n**What:** ${b.what || ""}\n\n**Why it matters:** ${b.why || ""}\n\n**Outcomes:**\n${(b.outcomes || []).map((o) => `- ${o}`).join("\n")}`;
    if (b.type === "explain") return `### ${b.title || "Explanation"}\n\n${b.md || ""}${b.levels ? Object.entries(b.levels).map(([k, v]) => `\n\n_${k} version:_ ${v}`).join("") : ""}`;
    if (b.type === "worked") return `### Worked example: ${b.title || ""}\n\n**Problem:** ${b.problem || ""}\n\n${(b.steps || []).map((s, i) => `${i + 1}. ${typeof s === "string" ? s : `${s.do || ""} ${s.why ? `(_${s.why}_)` : ""}`}`).join("\n")}\n\n**Answer:** ${b.answer || ""}${(b.pitfalls || []).length ? `\n\n**Pitfalls:** ${b.pitfalls.join("; ")}` : ""}`;
    if (b.type === "prereq") return b.note ? `### Before you start\n\n${b.note}` : "";
    return "";
  };
  const md = [
    `# Review sheet: ${t.title}`,
    `Topic id: \`${t.id}\` · Version ${t.review.version} · Content hash \`${contentHash(t)}\` · State: ${STATE_LABELS[t.review.state]} · Level: ${t.level || "not set"}`,
    `Generated ${today()}. Review the content below, then record the result with:\n\n\`npm run review -- verify ${t.id} --reviewer "Your name" --checklist ${CHECK_KEYS.map((k) => `${k}=pass`).join(",")} --note "..."\`\n\nUse \`fail\` for any item that needs correcting and describe the fix in --note (or use \`corrections\`).`,
    `## Checklist\n\n| Check | What to confirm | pass / fail / n/a |\n|---|---|---|\n${CHECKLIST.map(([k, d]) => `| ${k} | ${d} | |`).join("\n")}`,
    `## Summary\n\n${t.summary}`,
    t.review.notes ? `## Notes from the author\n\n${t.review.notes}` : "",
    `## Concepts\n\n${t.concepts.map((c) => `- **${c.title}** (\`${c.id}\`): ${c.definition}`).join("\n")}`,
    `## Lesson\n\n${(t.lesson?.blocks || []).map(blockMd).filter(Boolean).join("\n\n")}`,
    `## Questions (${items.length})\n\n${items.map((it, n) => `**${n + 1}. [${it.use} · ${it.type}${it.difficulty ? ` · ${it.difficulty}` : ""}] \`${it.id}\`**\n\n${it.prompt}\n\n${it.type === "mcq" ? it.options.map((o, i) => `- ${letter(i)}. ${o}${i === it.answer ? "  ✔" : ""}`).join("\n") + "\n\n" : ""}Marked answer: **${ans(it)}**\n\n${it.hint ? `Hint: ${it.hint}\n\n` : ""}Explanation: ${it.explanation}`).join("\n\n")}`,
    `## Flashcards\n\n${(t.flashcards || []).map((f) => `- **${f.front}** — ${f.back}`).join("\n")}`,
    `## Knowledge Vault entries\n\n${(t.vault || []).map((v) => `- **${v.name}** (${v.category})${v.formula ? `: $${v.formula}$` : ""} — ${v.explanation}`).join("\n")}`,
    `## Sources\n\nAdapted from: ${(t.sources || []).join(", ") || "none (original Recalro writing)"}\n\nFurther reading: ${(t.furtherReading || []).join(", ") || "none"}`,
  ].filter(Boolean).join("\n\n");
  fs.mkdirSync(SHEETS, { recursive: true });
  const out = path.join(SHEETS, `${t.id}.v${t.review.version}.md`);
  fs.writeFileSync(out, `${md}\n`);
  console.log(`Review sheet written: ${path.relative(ROOT, out)}`);
  process.exit(0);
}

if (cmd === "submit") move(hit, "awaiting-review", { by: opt("by"), note: opt("note") });
else if (cmd === "verify") {
  const reviewer = opt("reviewer");
  const raw = Object.fromEntries((opt("checklist") || "").split(",").filter(Boolean).map((kv) => kv.split("=").map((x) => x.trim())));
  const missing = CHECK_KEYS.filter((k) => !raw[k]);
  if (missing.length) die(`Checklist incomplete. Missing: ${missing.join(", ")}. Use pass, fail or n/a for each.`);
  const bad = Object.entries(raw).filter(([k, v]) => !CHECK_KEYS.includes(k) || !["pass", "fail", "n/a"].includes(v));
  if (bad.length) die(`Unknown checklist entries: ${bad.map(([k, v]) => `${k}=${v}`).join(", ")}`);
  const failed = CHECK_KEYS.filter((k) => raw[k] === "fail");
  if (failed.length && !opt("note")) die("Some checks failed: say what needs correcting with --note.");
  if (failed.length) move(hit, "corrections-required", { by: reviewer, checklist: raw, note: opt("note") });
  else {
    t.review.reviewedBy = reviewer; t.review.reviewedAt = today();
    move(hit, "academically-verified", { by: reviewer, checklist: raw, note: opt("note") });
  }
} else if (cmd === "corrections") {
  if (!opt("note")) die("Say what needs correcting with --note.");
  move(hit, "corrections-required", { by: opt("reviewer") || opt("by"), note: opt("note") });
} else if (cmd === "approve") {
  t.review.approvedBy = opt("by"); t.review.approvedAt = today();
  move(hit, "approved-for-publication", { by: opt("by"), note: opt("note") });
} else if (cmd === "publish") {
  if (!flag("confirm")) die("Publishing makes this visible to every student. Re-run with --confirm once the owner has approved it.");
  move(hit, "published", { by: opt("by"), note: opt("note") });
  console.log("Now run: npm run library:build");
} else if (cmd === "bump") {
  if (!opt("by") || !opt("note")) die("Say who edited it (--by) and what changed (--note).");
  t.review.version += 1;
  const verifiedish = ["beta", "academically-verified", "approved-for-publication", "published"].includes(t.review.state);
  t.review.history.push({ state: t.review.state, by: opt("by"), at: today(), version: t.review.version, contentHash: contentHash(t), note: `Edited: ${opt("note")}` });
  if (verifiedish) { t.review.state = "awaiting-review"; t.review.history.push({ state: "awaiting-review", by: opt("by"), at: today(), version: t.review.version, contentHash: contentHash(t), note: "Edited after verification: needs review again" }); }
  save(hit);
  console.log(`${t.id}: now version ${t.review.version}${verifiedish ? ", back to awaiting review" : ""}`);
} else die(`Unknown command ${cmd}. Try: npm run review -- help`);
