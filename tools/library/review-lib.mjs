/* Shared academic review rules for the Recalro library (used by build.mjs and review.mjs). */
import crypto from "node:crypto";

export const REVIEW_STATES = ["ai-draft", "beta", "awaiting-review", "corrections-required", "academically-verified", "approved-for-publication", "published", "archived"];
export const STATE_LABELS = {
  "ai-draft": "AI draft",
  beta: "Beta (checked by AI, not reviewed by an academic)",
  "awaiting-review": "Awaiting review",
  "corrections-required": "Corrections required",
  "academically-verified": "Academically verified",
  "approved-for-publication": "Approved for publication",
  published: "Published",
  archived: "Archived",
};
/* Allowed moves. Publication is always a separate, deliberate step by the owner. */
export const TRANSITIONS = {
  "ai-draft": ["beta", "awaiting-review", "archived"],
  // Beta is public but is not a review. An academic can verify it while it is live, or send it back, which takes it down.
  beta: ["awaiting-review", "corrections-required", "academically-verified", "archived"],
  "awaiting-review": ["beta", "corrections-required", "academically-verified", "archived"],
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

/* What must have passed before a formula may go out as beta. These are AI and automated checks, never academic review. */
export const BETA_CHECKS = {
  structure: "Formula, units, rearrangements and distractors verified by the validator",
  worked: "Worked example recomputed from its given numbers",
  questions: "Generated questions checked for one right answer",
  marking: "Right answers accepted and wrong ones refused by the marking code",
  demonstration: "Demonstration run in a browser",
  reading: "Statement, assumptions, comparisons, hints and mistakes read through by AI",
};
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
/* Problems with a formula's beta record: who allowed it, when, which checks passed, and for exactly which content. */
export function betaProblems(f) {
  const b = f.review?.beta, out = [];
  if (!b) return ["state beta needs a review.beta record"];
  if (f.schema !== "recalro.formula/1") out.push("only Formula Quest formulas can be released as beta");
  if (!b.authorisedBy || !b.at) out.push("review.beta needs authorisedBy and at");
  if (b.contentHash !== contentHash(f)) out.push("content changed after the beta checks: run them again, then release it again");
  const missing = Object.keys(BETA_CHECKS).filter((k) => b.checks?.[k] !== "pass");
  if (missing.length) out.push(`beta checks not passed: ${missing.join(", ")}`);
  return out;
}
/* What students may see, and as what: "published" (academically reviewed), "beta", or null.
   A beta formula stays live as beta while a finished review waits for the owner's approval. */
export function liveAs(f) {
  const s = f.review?.state;
  if (s === "published") return "published";
  return ["beta", "academically-verified", "approved-for-publication"].includes(s) && f.review.beta && !betaProblems(f).length ? "beta" : null;
}
/* Problems that make a topic's review record invalid. Empty array = valid. */
export function reviewProblems(topic) {
  const r = topic.review || {}, out = [];
  if (!REVIEW_STATES.includes(r.state)) return [`review.state must be one of ${REVIEW_STATES.join(", ")}`];
  if (!Number.isInteger(r.version) || r.version < 1) out.push("review.version must be a positive whole number");
  if (!Array.isArray(r.history) || !r.history.length) out.push("review.history must record at least the draft");
  if (r.state === "beta") {
    out.push(...betaProblems(topic));
    if (r.reviewedBy || r.reviewedAt || r.approvedBy) out.push("a beta formula must not carry an academic reviewer or approval");
  }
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
