# Built-in learning ecosystem: development progress report

Updated: 27 December 2026 · Environment: local development only. **Nothing committed, pushed or deployed. No production system touched.**

## Summary

A small but complete learning experience now works end to end in development:

- Search any topic.
- Find a lesson (or an honest "no reviewed lesson yet" with a clearly labelled AI option).
- Learn step by step, answer checks, get explanations and similar questions, and work through examples.
- Practise, then pass a mastery check.
- Save flashcards and formulas for spaced repetition.
- See real progress on the dashboard, and resume after reload.

It runs on a reusable content engine (validated JSON lessons, one lesson player, one search index) that is already exercised by three subjects: Physics, Mathematics and General Studies (GST 118).

**The five lessons are AI-assisted drafts awaiting academic review.** They appear only in the local preview build. The live site's published build contains no lessons until a named reviewer approves them, so deployed students would see the search, external textbook links, the labelled AI option and past questions, but no draft content.

## Status by phase (approved order A–H)

| Phase | Status | What exists |
|---|---|---|
| **A. Critical blockers** | Done in dev; production steps documented | Fail-closed AI daily quota restored on all AI routes (tutor, teach, voice, transcribe, speech); account deletion restored (route and Settings UI); 3 MB upload caps; static allow-list (Node) so source, docs, `.env` and content aren't served; security headers; auth fetch timeouts and error handling; sync rewritten to optimistic concurrency with conflict merge (no schema change); honest community copy restored. See `PRODUCTION_CHANGES.md`. |
| **B. Content foundation** | Done (engine); content started | Versioned schemas (`recalro.topic/1` etc.); 11 subjects with modules; source registry with edition-level licence records; build validator that enforces the review gate and licence rules; lexicon; GST 118 course map; past-question concept map; authoring guide (`content/library/README.md`). |
| **C. Library + global search** | Done | `#/app/learn` library home; BM25 keyword search with intent detection, synonyms, misspelling correction, course codes and phrase boosts; grouped results (lessons, concepts, formulas, examples, practice, courses, past questions, external reading); best-topic summary card. The scorer is isolated so a semantic re-ranker can be added later. |
| **D. Universal guided engine** | Done | One lesson player for reviewed lessons and AI sessions: intro → prerequisites → explanation (simpler / standard / deeper) → quick checks → worked examples (step reveal) → practice (hints) → mastery check → revise and save. Wrong answers show the correct answer, an explanation, a similar question and a tutor hand-off. Sessions save, resume and sync. AI "Teach me" via `/api/teach` (structured JSON, validated, labelled AI-generated). |
| **E. Pilot content** | Drafts written; **awaiting academic review** | GST 118: scientific method, origin of life, solar system and cosmology (3 of 9 units). Physics: Newton's second law. Mathematics: introduction to differentiation. Planned next (ids already reserved by verified chapter links): quadratic equations, mole concept, mitosis and meiosis, central tendency, law of demand, stress and strain; plus binary numbers, subject–verb agreement, validity and soundness. |
| **F. Integration** | Mostly done | Dashboard (search-first; continue learning; subjects; uploads made secondary); recommendations; Weakness Detector (lesson concepts); quests and accuracy count lesson answers (repeats excluded); Knowledge Vault and flashcards (KaTeX rendering); Past Questions "Learn this concept" on wrong answers, mistakes and results; tutor hand-offs. **Not yet:** Exam Readiness doesn't use lesson or past-question evidence; Quick Practice / Exam Simulator are still empty for library topics; tutor answers can't yet be saved as lesson sessions. |
| **G. Mobile, performance, accessibility** | Partly done | Mobile-first CSS; checked at 320, 390, 768 and 1366 px in light and dark themes; KaTeX lazy-loaded only when maths appears; library JSON loaded on demand (index 6–30 KB, topics separately). Not done: a formal accessibility audit (screen reader, contrast); a throttled-network timing pass for the new pages. |
| **H. End-to-end testing** | Done for what can run locally | 37 unit tests (`npm test`); two browser journeys (43 automated steps); a regression sweep of 32 routes × 2 widths × 2 themes. Details below. |

## Acceptance test (new student)

Run in headless Chrome at 390 × 844 (mobile emulation) against the local server, with a fresh browser profile.

| # | Step | Result | Notes |
|---|---|---|---|
| 1 | Register | **Not verifiable locally** | No Supabase project configured in dev. The test stubs a signed-in user. |
| 2 | Onboarding | **Not verifiable locally** | Same reason. Existing flow unchanged. |
| 3 | Dashboard with no uploads | Pass | Search box, subjects, "Start with" topics, primary action "Start learning"; uploads now secondary. |
| 4 | Search "Newton's second law" | Pass | Also "newtons 2nd law" and "F = ma". |
| 5 | Discover the lesson | Pass | Summary card: draft label, introduction, prerequisites, counts, actions, verified OpenStax chapter link. |
| 6 | Start learning | Pass | 17-step lesson. |
| 7 | Worked example | Pass | Step-by-step reveal, answer, common mistake. |
| 8 | Knowledge check | Pass | |
| 9 | Answer wrong | Pass | |
| 10 | Explanation | Pass | Your answer vs correct answer, with an explanation. |
| 11 | Similar question | Pass | Same concept, answered correctly. |
| 12 | Mastery assessment | Pass | 5 random items, no hints, review at the end. 5/5 and 4/5 both reach "understood". |
| 13 | Save concept for revision | Pass | 4 flashcards into a "Physics › Mechanics" deck (SR-scheduled); 2 vault entries. |
| 14 | Genuine progress on dashboard | Pass | XP, streak, accuracy and "continue learning" all come from recorded answers. State is "Understood", not "Mastered": mastery needs a second pass on a later day. |
| 15 | Sign out and return | **Partly verified** | Reload (same device) is verified. Cloud sign-out → sign-in → restore needs Supabase and wasn't run. |
| 16 | Resume without loss | Pass (local) | Same step, same cards, XP and state after a full reload. |

**Mathematics journey:** pass. Covers "What is differentiation?", the misspelling "diffrentiation", KaTeX-rendered tables and display maths, wrong check → similar question, numeric answers and input validation, and a mastery check at 80% with a weak concept flagged.

**GST 118 journey:** pass. Covers the "GST 118" course card with past questions, the course map (honestly shows 4 of 9 units with lessons), the scientific-method lesson, a typed-answer item accepting variants, and the Past Questions → "Learn this concept" link for mapped concepts only.

**Published-site simulation** (`localStorage["recalro-library"]="published"`): pass. No draft lessons reachable; draft topic files return 404; "Newton's second law" shows only the external chapter link and a prominent AI option.

## Reliance on mocks, missing persistence and unfinished work

- **AI Teach-me:** the browser flow (labelling, conversion, player, save, resume) was tested with a **mocked** `/api/teach` response. The server route was unit-tested with mocked Supabase and OpenAI. **No real OpenAI call was made.** Lesson quality from the live model is unverified.
- **Accounts and cloud sync:** not exercised against real Supabase. Merge logic is unit-tested; conflict handling with a real database is unverified.
- **Signed-in state** was stubbed in browser tests.
- **Content review:** all 5 lessons are `ai-draft`. No academic reviewer has checked them yet, so nothing is published.
- **Content coverage:** 5 topics across 3 subjects. 8 other subjects have modules defined but no lessons; they don't appear in the library until they do.
- **Course outline:** the GST 118 map is inferred from past papers and labelled as such; it is not an official outline.
- **Not built yet:** Exam Readiness using lesson and past-question evidence; library items in Quick Practice and Exam Simulator; saving tutor chats as lesson sessions; per-concept flashcard links back to the lesson; an accessibility audit.
- No learning statistics are fabricated. Every number shown is computed from the student's own recorded answers.

## Licensing position (unchanged from the plan)

- OpenStax (7 titles) is **link-only**. The books are CC BY-NC-SA 4.0 with an explicit restriction on generative-AI use, so nothing from them is copied, adapted or sent to AI.
- forall x: Calgary (CC BY 4.0) and OpenIntro Statistics (CC BY-SA 3.0) are verified at the publisher and ready to adapt, but are currently used as links only.
- Lesson text is original Recalro writing (AI-assisted, pending review).
- Permission drafts for OpenStax, NOUN and EKSU are in `PERMISSION_REQUESTS.md`. **Not sent.**

## How to run it

```
npm run library:preview   # build drafts for local preview
npm run dev               # http://localhost:8000 → open the workspace → Learn
npm test                  # unit tests
npm run library:check     # validate content
```

## Decisions needed from the owner

1. **Academic reviewers** for Physics, Mathematics and GST, so the five drafts can be checked and published.
2. **Approve the production steps** in `PRODUCTION_CHANGES.md`. The quota migration must come before deployment, and `.vercelignore` must be in place before `content/` is committed.
3. **Approve and send** the permission requests (EKSU is the most urgent, given the past-paper exposure).
4. **Commit and deploy** when ready. Nothing has been committed.
