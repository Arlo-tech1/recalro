/* Printable review sheet for one Formula Quest formula (npm run review -- sheet <formula-id>).
   Marked answers are computed here with the same maths engine the app uses. */
import { createRequire } from "node:module";
import { STATE_LABELS, CHECKLIST, CHECK_KEYS, contentHash } from "./review-lib.mjs";
import { symsOf, texMap, envOf } from "./formulas.mjs";
const M = createRequire(import.meta.url)("../../app/formula-math.js");

export function formulaSheet(f, today) {
  const syms = symsOf(f), name = texMap(f), tex = (s) => M.toTex(M.parse(s, syms), name);
  const unit = (s) => f.vars.find((v) => v.s === s)?.unit || "";
  const answer = (p) => (f.kind === "rule" ? `$${tex(p.ans)}$` : `${M.show(M.evaluate(M.parse(f.solve[p.find], syms), envOf(f, p.given)), 4)} ${unit(p.find)}`);
  const list = (a) => a.map((x) => `- ${x}`).join("\n");
  const steps = (a) => a.map((s, i) => `${i + 1}. ${s}`).join("\n");
  return [
    `# Review sheet: ${f.name}`,
    `Formula id: \`${f.id}\` · Version ${f.review.version} · Content hash \`${contentHash(f)}\` · State: ${STATE_LABELS[f.review.state]} · Reviewer: ${f.review.reviewedBy || "none yet"} · Reviewed: ${f.review.reviewedAt || "not yet"}`,
    `Generated ${today}. Review the content below, then record the result with:\n\n\`npm run review -- verify ${f.id} --reviewer "Your name" --checklist ${CHECK_KEYS.map((k) => `${k}=pass`).join(",")} --note "..."\`\n\nUse \`fail\` for anything that needs correcting and describe the fix in --note.`,
    `## Checklist\n\n| Check | What to confirm | pass / fail / n/a |\n|---|---|---|\n${CHECKLIST.map(([k, d]) => `| ${k} | ${d} | |`).join("\n")}`,
    `## The formula\n\n$$${f.lhsTex || tex(f.lhs)} = ${f.rhsTex || tex(f.rhs)}$$\n\n**What it means:** ${f.what}\n\n**Why it matters:** ${f.why}\n\n**Where it is used:** ${f.where.join("; ")}\n\n**Recall prompt:** ${f.cue}`,
    `## Variables\n\n| Symbol | Name | Unit | Explanation |\n|---|---|---|---|\n${f.vars.map((v) => `| $${v.tex}$ | ${v.name}${v.const != null ? ` (taken as ${v.const})` : ""} | ${v.unit || "none"} | ${v.about} |`).join("\n")}`,
    `## Assumptions and limits\n\n${list(f.assume)}`,
    f.solve ? `## Rearranged forms\n\n${list(Object.entries(f.solve).map(([k, v]) => `$${name(k)} = ${tex(v)}$`))}\n\n${Object.entries(f.steps || {}).map(([k, s]) => `**Steps for $${name(k)}$**\n\n${steps(s)}`).join("\n\n")}` : "",
    `## Common mistakes shown to students\n\n${list(f.wrong.map((w) => `$${tex(w.e)}$: ${w.why}`))}`,
    `## Problems\n\n${f.problems.map((p, i) => `${i + 1}. ${p.q || `Differentiate $${p.fTex || tex(p.f)}$.`}\n   Marked answer: **${answer(p)}**${p.steps ? `\n   Working: ${p.steps.join(" ")}` : ""}`).join("\n")}${f.range ? `\n\nThe app also makes up numeric questions for this formula: ${Object.entries(f.range).map(([k, [a, b, s]]) => `$${name(k)}$ from ${a} to ${b} in steps of ${s}`).join("; ")}.` : ""}`,
    f.uses?.length ? `## Questions used in particular paths\n\n${f.uses.map((p, i) => `${i + 1}. ${p.q}\n   Marked answer: **${answer(p)}** (${p.path.replace(/-/g, " ")})`).join("\n")}` : "",
    `## Comparison question\n\n${f.compare.q}\n\n${list(f.compare.options.map((o, i) => `${"ABCDEF"[i]}. ${o}${i === f.compare.answer ? "  ✔" : ""}`))}\n\n${f.compare.why}`,
    `## Worked example\n\n${f.worked.q}\n\n${steps(f.worked.steps)}\n\n**Answer:** ${f.worked.answer}`,
    `## Interactive demonstration\n\n${f.sim.look}\n\nTasks: ${f.sim.tasks.map((k) => k.label || `make the result ${k.out}`).join("; ")}`,
    `## Further reading (links only)\n\n${list(f.further.map((r) => `[${r.title}](${r.url})`))}`,
  ].filter(Boolean).join("\n\n");
}
