# Recalro: Learning System Implementation Roadmap

Date: 26 December 2026 · Status: **approved 27 December 2026; implementation under way in development.** Updated 28 December 2026.

## Implementation status (28 December 2026)

The owner approved D1–D6 as recommended:
- commercial;
- the owner arranges reviewers;
- content as files in git;
- KaTeX;
- GST 118 first, plus foundational topics in other subjects;
- permission requests drafted but not sent.

Work follows the approved order A–H, which replaces the phase numbering below where they differ. Full detail and test results are in `DEVELOPMENT_PROGRESS.md`. Everything is committed on `feature/intelligent-learning-ecosystem`; **nothing is pushed or deployed**.

| Approved phase | Maps to | Status |
|---|---|---|
| A. Critical blockers | Phase 0 | ✅ in dev. Production steps in `PRODUCTION_CHANGES.md`, not applied; migration 0003 runbook ready. |
| B. Content foundation | Phase 2 | ✅ engine, schemas, validator, review gate and workflow tool, source registry, publication gate |
| C. Library + global search | Phase 3 | ✅ includes textbook sections |
| D. Universal guided engine | Phase 4 | ✅ reviewed lessons and AI Teach-me share one player; tutor conversations can be saved as lessons |
| E. Content | Phase 2/4 content | 🟡 52 lessons drafted across 9 subjects (`ai-draft`), awaiting academic review; 1 open textbook (*forall x*, Part I) hosted and withheld pending clearance |
| F. Integration | Phases 5–6 | ✅ dashboard, weakness, quests, vault, flashcards, past questions, tutor, Quick Practice, Exam Simulator, Exam Readiness; course workspace |
| G. Mobile, performance, accessibility | Phase 7 | ✅ WCAG 2.2 AA automated audit and fixes; throttled timing; 390 px sweep of all lessons. Screen-reader and real-device testing still to do. |
| H. End-to-end testing | Phase 7 | ✅ for everything runnable locally. Supabase and live OpenAI paths unverified: `STAGING_TEST_PLAN.md`, blocked on staging access. |

**Next:**
1. Academic review of the 52 drafts, then publishing.
2. Owner clearance of the textbook.
3. Staging verification.
4. Production steps in order.
5. Upload architecture (`UPLOAD_ARCHITECTURE.md`).
6. Code loading per route.
7. The remaining GST 118 units, once the official outline is verified.

Estimates assume one experienced full-stack developer. Content authoring and academic review run in parallel and are tracked separately. Phase numbers follow §18 of the brief, with a Phase 0 added for prerequisites from the earlier audit.

## Decisions needed before Phase 2

| ID | Decision | Options | Recommendation |
|---|---|---|---|
| D1 | Is Recalro commercial (now or planned)? | Yes / No | Plan as **commercial**: NC sources (OpenStax, MIT OCW, OpenLearn) as links only |
| D2 | Who reviews academic content? | Paid subject reviewers / volunteer lecturers / owner | Paid reviewers per subject; at least 1 for GST, 1 for maths/physics |
| D3 | Content management for L1 | Files in git with PR review / database CMS now | **Files in git** for L1–L2; database CMS later |
| D4 | Add KaTeX (MIT licence, self-hosted, lesson pages only) | Yes / extend the in-house renderer | **Yes**: the current `R.md` only handles `\frac` and `\sqrt` |
| D5 | First pilot scope | GST 118 / all three GST courses / a maths module | **GST 118** first (9 topics, 26 tagged concepts, 39 linked questions), then GST 112 and 116 |
| D6 | Requests for permission | OpenStax (commercial and AI), NOUN (OER scope), EKSU (outlines, past-paper rights) | Send all three now; they take time |

## Phase 0: Prerequisites from the audit (≈ 1.5–2.5 weeks)

The new features would make these existing problems worse, so they come first:

- Restore AI quota enforcement (audit P0-01).
- Settle the EKSU past-paper rights position (P0-03).
- Restore account deletion (P0-02).
- Stop serving the repository root (P1-01).
- Add minimal tests and CI (part of P1-08).
- **Decide on the sync fix (P1-03)** before progress data grows.

**Exit:** audit gates G1–G5 pass.

## Phase 1: Research and audit ✅ (this document set)

Delivered:

- [ACADEMIC_LIBRARY_PLAN.md](ACADEMIC_LIBRARY_PLAN.md)
- [RESOURCE_SOURCES_AND_LICENSES.md](RESOURCE_SOURCES_AND_LICENSES.md)
- [GUIDED_LEARNING_ARCHITECTURE.md](GUIDED_LEARNING_ARCHITECTURE.md)
- [LEARNING_SEARCH_PLAN.md](LEARNING_SEARCH_PLAN.md)
- This roadmap.

**Exit:** owner approval plus decisions D1–D6.

## Phase 2: Content foundation (≈ 2 weeks engineering; content in parallel)

| Task | Effort |
|---|---|
| JSON schemas for subject, module, topic, concept, lesson, item, vault entry, source and course | 2 d |
| `tools/library/build.mjs`: validate, licence gate, review-state gate, write `data/library/*` | 3 d |
| Graph and catalogue for the pilot: GST 118 topics → global topic IDs, labelled "based on past examinations" | 1 d |
| Past-question concept map (`pastq-concepts.json`), reviewed by a person | 1 d |
| Authoring guide and templates (8-stage lesson, worked-example format, item types, house style, attribution) | 2 d |
| Review workflow in git (PR template, checklist, CODEOWNERS for reviewers) | 1 d |

**Content (parallel):** draft and review the GST 118 lessons (9 topics, about 18–25 lessons, about 150 items, about 40 vault entries).

**Exit:** the build produces a valid pilot library, and the licence gate rejects test items without permission.

## Phase 3: Discovery (≈ 2.5–3 weeks)

| Task | Effort |
|---|---|
| Learn home page, plus a new-user dashboard state (start learning, search, recommendations; upload is secondary) | 3 d |
| Subject and roadmap view (states, next action, animations, reduced-motion support) | 4 d |
| Topic page | 2 d |
| Search Stage A (index builder, client engine, search page, palette) | 10–13 d (see the search plan) |
| Personalisation from onboarding (institution, level, department, interests) | 2 d |

**Exit:** a new user can find and open GST 118 content and search it, with no upload.

## Phase 4: Guided learning (≈ 3 weeks)

| Task | Effort |
|---|---|
| Lesson player (8 stages, progress header, focus mode, offline queue) | 5 d |
| Item renderers: MCQ, true/false, fill-in, match, numeric with tolerance, short answer (self-check) | 4 d |
| Worked-example stepper | 1.5 d |
| Simpler / deeper variant toggle (reviewed variants; tutor hand-off when missing) | 1 d |
| Assessment mode on the CBT engine | 2 d |
| KaTeX integration, if D4 is approved | 1 d |
| Mobile QA sweep (320–1440 px) and dark/light checks | 1.5 d |

**Exit:** the complete learning journey for one GST 118 topic works on mobile.

## Phase 5: Learning intelligence (≈ 2–2.5 weeks)

| Task | Effort |
|---|---|
| Event types and concept-mastery derivation (§3 of the architecture), with unit tests | 4 d |
| Library flashcards into SM-2 (Stage 8) | 1.5 d |
| Weakness Detector, Memory center and Readiness rewired to concept mastery (fixes audit F52/F54) | 3 d |
| Recommendation engine (roadmap next action, dashboard) | 2 d |
| If the sync fix uses tables: `learning_events` and `concept_mastery` migrations (prepared, applied only with approval) | 2 d |

**Exit:** mastery reflects independent, spaced evidence; tests cover the state rules.

## Phase 6: Integration (≈ 1.5–2 weeks)

| Task | Effort |
|---|---|
| Past Questions: "Learn this concept", "Worked example", "Ask the tutor", "Back to my exam" (results page only during exam mode) | 2 d |
| Tutor: lesson context hand-off plus server grounding with reviewed lesson text and source titles; open-item guard | 2–3 d |
| Vault: Recalro library tab, save-by-reference, make-a-flashcard | 2 d |
| Gamification: new XP events with once-only rules, quests, milestones, module celebration | 2 d |
| Quick Practice and Exam Simulator fed by published practice items and cleared past questions | 1–2 d |

**Exit:** wrong past-question answer → lesson → practice → back into the CBT, all working, with the exam state kept.

## Phase 7: Quality assurance (≈ 1.5 weeks, plus ongoing)

- **Academic accuracy:** every pilot lesson reviewed and signed off (D2). An errata channel is live.
- **Licences:** run the source-registry audit; spot-check that attributions render.
- **End-to-end tests (Playwright):** register (test project) → learn → check → practise → assess → review the next day (clock mocked) → sign in on a second device.
- **Mobile:** the 130-screen overflow sweep extended to the new pages; manual checks on at least one real low-end Android phone and one iPhone.
- **Performance budget:**
  - Learn home ≤ 150 KB of extra JS (gzip).
  - A lesson ≤ 60 KB of JSON.
  - Search index ≤ 200 KB (gzip), lazily loaded.
- **Regression:** existing flows (flashcards, Past Questions, tutor) still pass.

**Exit:** the brief's final acceptance criteria 1–13 are demonstrated for the GST 118 pilot.

## Timeline summary

| Phase | Effort | Cumulative |
|---|---|---|
| 0: audit prerequisites | 1.5–2.5 wk | 2.5 wk |
| 2: content foundation | 2 wk | 4.5 wk |
| 3: discovery and search | 2.5–3 wk | 7.5 wk |
| 4: guided learning | 3 wk | 10.5 wk |
| 5: learning intelligence | 2–2.5 wk | 13 wk |
| 6: integration | 1.5–2 wk | 15 wk |
| 7: QA | 1.5 wk | **≈ 13–16.5 weeks** for the L1 pilot (GST 118 complete; GST 112 and 116 follow on the same engine with content effort only) |

**Content effort (parallel, not engineering):**

- L1 is about 60–80 lessons.
- At about 2–3 hours to draft plus 1–2 hours of review per lesson, that is roughly **250–400 person-hours**.
- Most of it is subject-expert time.

## Acceptance criteria mapping (brief, final section)

| # | Criterion | Delivered in |
|---|---|---|
| 1 | Register without uploads | Phase 3 (new-user state) |
| 2 | Discover subjects immediately | Phase 3 |
| 3 | Search questions, concepts and topics | Phase 3 (Stage A) |
| 4 | Legitimate built-in resources | Phase 2 licence gate plus Phase 7 audit |
| 5 | Structured lesson | Phase 4 |
| 6 | Worked examples | Phase 4 |
| 7 | Interactive checks | Phase 4 |
| 8 | Independent practice | Phase 4 |
| 9 | Explanations for mistakes | Phases 4 and 6 |
| 10 | Progress tracking | Phase 5 |
| 11 | Personalised revision | Phase 5 |
| 12 | Spaced repetition | Phase 5 |
| 13 | Continue across sessions | Phase 5 plus the audit sync fix |
