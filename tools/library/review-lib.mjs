/* Shared academic review rules for the Recalro library (used by build.mjs and review.mjs). */
import crypto from "node:crypto";

export const REVIEW_STATES = ["ai-draft", "awaiting-review", "corrections-required", "academically-verified", "approved-for-publication", "published", "archived"];
export const STATE_LABELS = {
  "ai-draft": "AI draft",
  "awaiting-review": "Awaiting review",
  "corrections-required": "Corrections required",
  "academically-verified": "Academically verified",
  "approved-for-publication": "Approved for publication",
  published: "Published",
  archived: "Archived",
};
/* Allowed moves. Publication is always a separate, deliberate step by the owner. */
export const TRANSITIONS = {
  "ai-draft": ["awaiting-review", "archived"],
  "awaiting-review": ["corrections-required", "academically-verified", "archived"],
  "corrections-required": ["awaiting-review", "archived"],
  "academically-verified": ["approved-for-publication", "corrections-required", "archived"],
  "approved-for-publication": ["published", "corrections-required", "archived"],
  published: ["corrections-required", "archived"],
  archived: ["ai-draft"],
};
export const CHECKLIST = [
  ["accuracy", "Academic accuracy: every statement, definition and fact is correct for the stated level"],
  ["clarity", "Clarity: explanations are clear and use plain language a first-year student can follow"],
  ["completeness", "Completeness: the outcomes are covered; nothing essential for the topic is missing"],
  ["maths", "Mathematical correctness: formulas, units, working and numeric answers are right (n/a if none)"],
  ["workedExamples", "Worked examples: each step is correct and the reasoning is shown"],
  ["questions", "Question accuracy: each question has exactly one correct answer and the marked answer is right"],
  ["explanations", "Answer explanations: explanations are correct and explain why wrong options are wrong"],
  ["attribution", "Source attribution: adapted material is credited; further reading points to the right chapters"],
  ["difficulty", "Academic difficulty: appropriate for the stated level (e.g. 100-level university)"],
];
export const CHECK_KEYS = CHECKLIST.map(([k]) => k);
export const NEEDS_REVIEWER = new Set(["academically-verified", "approved-for-publication", "published"]);
export const NEEDS_APPROVER = new Set(["approved-for-publication", "published"]);

const stable = (v) => Array.isArray(v) ? v.map(stable) : v && typeof v === "object" ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, stable(v[k])])) : v;
/* Hash of everything a reviewer judged: the whole topic except its review record. */
export function contentHash(topic) {
  const { review, ...rest } = topic;
  return crypto.createHash("sha256").update(JSON.stringify(stable(rest))).digest("hex").slice(0, 16);
}
/* The verification that the current state relies on: the latest history entry that verified the content. */
export function lastVerification(topic) {
  const h = topic.review?.history || [];
  for (let i = h.length - 1; i >= 0; i--) {
    if (h[i].state === "academically-verified") return h[i];
    if (h[i].state === "corrections-required" || h[i].state === "ai-draft") return null;
  }
  return null;
}
/* Problems that make a topic's review record invalid. Empty array = valid. */
export function reviewProblems(topic) {
  const r = topic.review || {}, out = [];
  if (!REVIEW_STATES.includes(r.state)) return [`review.state must be one of ${REVIEW_STATES.join(", ")}`];
  if (!Number.isInteger(r.version) || r.version < 1) out.push("review.version must be a positive whole number");
  if (!Array.isArray(r.history) || !r.history.length) out.push("review.history must record at least the draft");
  if (NEEDS_REVIEWER.has(r.state)) {
    const v = lastVerification(topic);
    if (!v) out.push(`state ${r.state} needs an academically-verified entry in review.history`);
    else {
      if (!v.by || !v.at) out.push("the verification entry needs the reviewer (by) and date (at)");
      if (v.contentHash !== contentHash(topic)) out.push("content changed after academic verification: send it back for review");
      const failed = CHECK_KEYS.filter((k) => !["pass", "n/a"].includes(v.checklist?.[k]));
      if (failed.length) out.push(`verification checklist not passed: ${failed.join(", ")}`);
      if (v.by && /\b(ai|gpt|claude|model|automated)\b/i.test(v.by)) out.push("an AI or automated check cannot stand in for an academic reviewer");
    }
    if (!r.reviewedBy || !r.reviewedAt) out.push(`state ${r.state} needs review.reviewedBy and review.reviewedAt`);
  }
  if (NEEDS_APPROVER.has(r.state) && !(r.approvedBy && r.approvedAt)) out.push(`state ${r.state} needs review.approvedBy and review.approvedAt (owner approval)`);
  return out;
}
