# Recalro: Guided Learning Architecture

Date: 26 December 2026 · Status: **design for approval**

This document covers lessons, progress and mastery, and how they connect to the systems that already exist (SM-2 flashcards, the Past Questions CBT, the vault, the tutor, gamification and insights).

## 1. Design principles

1. **Reuse, don't duplicate.** One question engine (extend the CBT), one scheduler (SM-2), one activity log (`R.record`), one vault.
2. **Completion is not mastery.** Opening or finishing a lesson is tracked separately from demonstrated understanding.
3. **Mastery needs evidence.** That means independent answers (no hint, no revealed answer), spaced in time, and confirmed by later recall.
4. **Honest labels.** Every piece of content shows its provenance:
   - "Recalro lesson · reviewed by …"
   - "Adapted from … (CC BY)"
   - "Past question · EKSU GST 118 2011/12"
   - "AI-generated · not reviewed"
5. **Mobile first, low data.** Load each lesson on its own (≈ 20–60 KB of JSON); no images unless they teach something.

## 2. Lesson model (8 stages)

A lesson is an ordered list of **blocks**. Each stage from the brief is made of blocks, so it can be short or long as the topic needs.

| Stage | Block types | Behaviour |
|---|---|---|
| 1. Introduction | `intro` (what, why, where used, outcomes) | Always first; about 1 screen |
| 2. Prerequisites | `prereq` (topic IDs plus a 1–2 question **readiness probe**) | If the probe fails, offer "Review X first (5 min)" or "Continue anyway". Never block. |
| 3. Explanation | `explain` (Markdown, maths, optional `figure`), `level` variants: `simpler` / `standard` / `deeper` | The "Explain more simply / more deeply" toggle switches between **reviewed** variants. Where no variant exists, it hands off to the tutor, labelled as AI. |
| 4. Worked examples | `worked` with steps: `given`, `find`, `formula`, `reasoning`, `steps[]`, `answer`, `pitfalls[]` | Reveal step by step ("Show next step"); "Try the next step yourself" option |
| 5. Knowledge checks | `check` (item ID) placed **between** explanation blocks | Instant feedback with explanation; a wrong answer can expand a short re-teach block |
| 6. Independent practice | `practice` (item IDs), hints shown on request | Answer stays hidden until submitted; using a hint marks the attempt *assisted* |
| 7. Mastery assessment | `assess` (generated set: 5–8 items across the topic's concepts, no hints) | Runs on the **CBT engine** in a new `assessment` mode; result updates concept mastery |
| 8. Long-term revision | `revise` (concept flashcards plus vault items) | "Add to my reviews" creates SM-2 cards tagged `source: library`; schedules the first review |

### Example lesson file (abridged)

```json
{
  "id": "les.phys.newton2.v1",
  "topicId": "phys.mech.newton-second-law",
  "version": 1,
  "reviewState": "published",
  "authorship": { "type": "recalro-original", "reviewedBy": "rev-014", "reviewedAt": "2027-02-10" },
  "sources": [],
  "estMinutes": 18,
  "blocks": [
    { "type": "intro", "md": "…" },
    { "type": "prereq", "topics": ["phys.mech.force", "math.alg.linear-eq"], "probe": ["itm.force.units.1"] },
    { "type": "explain", "level": "standard", "md": "…$F = ma$…" },
    { "type": "check", "item": "itm.newton2.concept.1" },
    { "type": "worked", "given": ["m = 4 kg", "a = 3 m/s²"], "find": "F", "formula": "F = ma", "steps": ["…"], "answer": "12 N", "pitfalls": ["Forgetting to convert g to kg"] },
    { "type": "practice", "items": ["itm.newton2.num.1", "itm.newton2.num.2"] },
    { "type": "assess", "concepts": ["con.newton2.relation", "con.newton2.units"], "count": 6 },
    { "type": "revise", "cards": ["crd.newton2.1", "crd.newton2.2"], "vault": ["vlt.newton2"] }
  ]
}
```

### Item types and marking

| Type | Marking | Notes |
|---|---|---|
| MCQ / true-false | Exact | Reuse CBT option components |
| Fill in the blank | Normalised string match plus accepted alternatives | Case, space and diacritic insensitive |
| Matching | All pairs correct; partial credit recorded | Tap-to-pair on mobile (no drag needed) |
| Numeric | Value ± `tolerance` (absolute or %), optional unit check | Unit mismatch gets specific feedback |
| Short explanation | (a) self-assessment against a model answer (no AI), or (b) AI rubric marking through `/api/learn/check` with quota | AI marking is labelled; its result counts as *assisted* evidence only |

## 3. Progress and mastery model

### 3.1 Two separate tracks

| Track | Meaning | Source |
|---|---|---|
| **Lesson progress** | Stages reached, blocks completed, time on lesson | `lesson` events |
| **Concept mastery** | Demonstrated, independent, retained understanding | `check`, `practice`, `assess`, `review` and `pastq` events |

Topic mastery is aggregated from its concepts. Subject mastery is aggregated from its topics, weighted by estimated minutes.

### 3.2 Learning states (per concept, mirrored per topic)

| State | Rule (initial proposal; to be tuned with data) |
|---|---|
| Not started | No events |
| Learning | Lesson opened or checks attempted; fewer than 2 independent correct answers |
| Practising | ≥2 independent correct answers, but not yet on two different days |
| Needs revision | A wrong independent answer after reaching Practising or higher, **or** predicted recall below 70% (forgetting model) |
| Improving | Correct independent answer after a "Needs revision" state, on a different session ≥10 minutes later (same rule as `pastq.js`) |
| Mastered | Independent correct answers on **≥2 different days**, at least one **≥1 day after** the last mistake, mastery-assessment score ≥80% on that concept, and predicted recall ≥80% |

Mastery decays. When predicted recall drops below the threshold, the state returns to Needs revision and a review is scheduled. This reuses the retention model in `app/core.js` (0.9^(days/stability)).

**Evidence weights:**

| Evidence | Weight |
|---|---|
| Independent mastery-assessment answer | 1.0 |
| Independent practice answer | 0.8 |
| Past question (`pastq`) | 1.0 |
| In-lesson check (just taught, so weaker evidence) | 0.4 |
| Assisted answer (hint, AI-marked, revealed) | 0.2 |
| Lesson completion | 0 |

### 3.3 Event schema (extends `R.record`)

```js
{ t: "lesson",  lessonId, topicId, stage, action: "open"|"complete-stage"|"complete", ms }
{ t: "check",   itemId, conceptIds, correct, assisted, hintUsed, lessonId }
{ t: "practice",itemId, conceptIds, correct, assisted, hintUsed }
{ t: "assess",  topicId, items: [{ itemId, conceptIds, correct }], score }
// existing, now also feeding concept mastery:
{ t: "pastq",   qid, course, topic, concept, correct, ... }   // concept → mapped to graph concept IDs
{ t: "review",  cardId, rating, ... }                          // library cards carry conceptId
```

**Mapping past questions.** Each past-question `concept` string maps to a graph concept ID through `data/library/maps/pastq-concepts.json`, reviewed by a person and not auto-guessed. Unmapped concepts still feed Past Questions mistakes as they do today.

### 3.4 Storage

- **Until audit P1-03 is fixed:** events go into `R.state.activity`, as today, with a cap (keep raw events for 120 days; roll older ones into per-concept summaries). Concept mastery is *derived* on load, never stored as free numbers. That keeps it honest and recomputable.
- **Target:** an append-only `learning_events` table plus a derived `concept_mastery` table, with own-row RLS and server timestamps. The client caches; the server is the source of truth for anything competitive.

## 4. Connections to existing features

| Existing feature | Connection |
|---|---|
| **Flashcards / SM-2** | Stage 8 adds library cards (`source:"library"`, `conceptId`) to the same deck and scheduler. Review ratings feed concept mastery (Again/Hard = incorrect; Good/Easy = correct independent recall). |
| **Past Questions** | After a wrong answer, the feedback panel adds: *Learn this concept* (opens the lesson at the concept's explanation block), *Worked example*, *Similar questions* (existing), *Ask the tutor* (with context), *Back to my exam*. The CBT run is already saved in state (`R.state.pastq.active`), so returning resumes exactly where the student was. Exam mode shows these links only on the results page, so learning help never leaks into a live exam. |
| **Exam Simulator / Quick Practice** | Fed from published `practice` items plus cleared past questions, by subject and topic. This ends the permanently empty screens (audit P1-11). |
| **Weakness Detector** | Reads concept mastery: concepts in Needs revision, or with a high independent error rate, ranked by how much exam weight their topic carries. |
| **Forgetting curve / Memory center** | Uses concept-level predicted recall in addition to card-level. |
| **Exam Readiness** | The practice part uses independent practice, assessment and past-question accuracy for the course's topics. This fixes the 65% ceiling found in the audit. |
| **Knowledge Vault** | Library entries are browsable. "Save" copies a reference (not the text) into `savedVault`, so updates and errata flow through. "Make a flashcard" creates an SM-2 card. |
| **AI Tutor** | "Ask about this" passes `{lessonId, topicId, blockId, selectedText?}`. The server adds the **reviewed lesson text** (Recalro-owned or permitted) to the instructions as grounding, with the source title. Policy: guide, don't give final answers to practice and assessment items while they are open (the tutor receives `itemOpen: true`). |
| **Gamification** | XP: lesson stage completion (once per lesson per day), first-time correct check (once per item), assessment pass, concept reaching Mastered (once), module completion (once). Repeat opens earn 0. The same anti-farming pattern as `pastq` (XP once per question per day). New quests, e.g. "Master 1 concept today". |
| **Dashboard** | New-user state shows "Start learning": recommended topics from onboarding, plus search. "Upload notes" becomes secondary. |
| **Analytics** | New charts: concepts by state; time per subject; checks accuracy. Clearly labelled estimates; no invented numbers. |

## 5. Personalised roadmap

- The roadmap view for a subject comes from the graph order plus prerequisites.
- **Node states** come from concept and topic mastery (§3.2): not started, learning, practising, needs revision, improving, mastered.
- **Each node shows:**
  - state
  - lesson completion percentage
  - mastery level
  - estimated minutes
  - prerequisites, with any unmet ones flagged
  - counts of lessons, practice items and past questions
  - one **recommended next action**
- **Recommendation rule** (in order):
  1. Overdue revision.
  2. Due past-question mistakes.
  3. Continue the in-progress lesson.
  4. Next topic whose prerequisites are at Practising or higher.
  5. A topic matching onboarding interests.
- **Free exploration** is always allowed. Unmet prerequisites show a gentle note, never a lock.
- **Animation.** Node completion pulse and path fill, respecting `prefers-reduced-motion` (the existing `R.reducedMotion()`). Premium styling from the current design system, not cartoonish.

## 6. Mobile interaction rules

- A lesson is a vertical flow of cards with a sticky slim header: back, a progress bar across the 8 stages, and a focus-mode toggle.
- The bottom tab bar is hidden inside the lesson player and the assessment, as the CBT already does. It returns on exit.
- Checks use full-width options (≥48 px tall). Numeric answers use `inputmode="decimal"`.
- Maths: KaTeX rendered at the reading size; wide equations scroll sideways *inside* their own box, never the page.
- Figures: tap to expand into a full-screen viewer; SVG preferred.
- Choices use segmented controls and bottom sheets, not `<select>`.
- Works offline once the lesson is loaded: events queue locally and sync later.

## 7. Content management and review workflow

**Phase 1 (recommended, D3): files in git.**

- `content/library/**.md|json` with front-matter: `reviewState`, `version`, `sources`, `reviewedBy`.
- Changes arrive as pull requests. The reviewer approves in the PR.
- `tools/library/build.mjs` validates the schema and **refuses to publish** anything that is:
  - not `published`,
  - missing a reviewer,
  - missing licence records, or
  - built on a source whose permissions don't cover the use.
- Git provides full version history and provenance.

**Later: database CMS.**

- Tables `content_items`, `content_versions`, `content_sources`, `content_reviews`, `user_roles` (editor, reviewer, publisher), with a small admin UI.
- Content stays separate from student progress tables.

**States** (as in the brief): draft → awaiting academic review → verified → approved for publication → published → archived. Nothing moves to published automatically.

**Errata.** A "Report a problem" button on every block files a structured report. Fixes bump the version; mastery evidence remains valid unless the reviewer marks the item "answer changed".

**As built (28 December 2026).**
- The workflow is the `npm run review` tool (`ACADEMIC_REVIEW_WORKFLOW.md`). Each step records who, when, the version and a content hash, so an edited lesson can't ride on an earlier review.
- Publication is enforced by a deny-by-default gate (`lib/publication.js`) and a public build that audits its own output (`tools/build-public.mjs`).

## 8. Textbook reader (as built)

Open textbooks are a separate content type from lessons. They are not reviewed through the lesson workflow; they are cleared per book.

- **Source:** `content/library/books/<id>/book.json` (licence, attribution, statement of changes, pinned source commit and hash, chapters → linked topic ids) plus one `R.md` Markdown file per chapter. The build rejects a book unless its `sources.json` entry is `use: "host"` with publisher-verified permission for hosting, adaptation, commercial use and AI processing.
- **Build output:** `books/index.json`, `books/<id>/<chapter>.json` (text, sections, prev/next, linked topics that are themselves published), section-level search docs (`kind: "book"`), and `index.topicBooks` for "Read in the textbook" links. The published build includes only books cleared in `content/publication/clearance.json`.
- **Routes:** `#/app/learn/book/<id>` shows the contents, in-book search and bookmarks; `#/app/learn/book/<id>/<chapter>?s=<section>` shows the chapter.
- **Progress:** the student's furthest reading point per chapter is kept in `learn.reading[<book>/<chapter>]`, as `{pct, done, updatedAt}`. Bookmarks are in `learn.bookMarks` (records with ids, capped at 50). Both sync through the existing state merge: newer record wins, lists are unioned by id.
- **Rule:** reading is tracked as "read" only. It never creates a lesson session, answer evidence, understanding or mastery. Chapters link to their practice lessons, where evidence is recorded.
