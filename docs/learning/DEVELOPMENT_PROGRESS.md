# Built-in learning ecosystem: development progress report

> **Update, 2026-12-28:** the past papers and question collections are public again by the site owner's decision, without written permission on file. See `PAST_QUESTIONS_REMEDIATION.md`.

Updated: 28 December 2026 · Branch `feature/intelligent-learning-ecosystem` (11 commits ahead of `main`).

- **Committed on the branch only. Nothing pushed or deployed. No production system touched.**
- No permission request sent.
- No academic draft published.

## Summary

A complete learning experience works end to end in development:
- search;
- a lesson (or a clearly labelled AI lesson);
- guided steps with interactive visuals;
- checks, worked examples, practice and a mastery check;
- revision through flashcards, the vault and spaced repetition;
- Quick Practice, the Exam Simulator and Exam Readiness;
- courses, with a course workspace;
- built-in textbooks.

All of it runs on one content engine: validated JSON lessons, one lesson player, one search index and one library build with a publication gate.

**Content: 52 lessons, all unreviewed AI drafts** (46 written since the expansion brief). There is also **one hosted textbook** (*forall x: Calgary*, Part I). None of it reaches the live site:
- the published build contains only reviewed lessons (none yet) and cleared books (none yet);
- `tools/build-public.mjs` audits the output to prove it.

## Status by area

| Area | Status | Notes |
|---|---|---|
| Critical blockers (quota, deletion, caps, allow-list, headers, sync) | Done in dev | Production steps in `PRODUCTION_CHANGES.md`. Migration 0003 must be applied before deploying (`MIGRATION_0003_RUNBOOK.md`). |
| Content engine, schemas, validator, review gate | Done | Review workflow tool and checklist: `ACADEMIC_REVIEW_WORKFLOW.md`. |
| Library and search | Done | Search now also returns textbook sections ("In the textbooks"). |
| Guided lessons and AI Teach-me | Done | Tutor conversations can be saved as lessons. Follow-up questions open without leaving a lesson. |
| Interactive courseware | Done | 8 visual widgets (graph, force-cart, gear-train, projectile, sequence, derivation, formula, timeline), each with stated assumptions, guided tasks, a static alternative and reduced-motion support. Course workspace with curriculum, progress and continue. |
| Practice, exams, readiness | Done | Library lessons feed Quick Practice, the Exam Simulator and Exam Readiness (from answer evidence only). |
| **Textbooks** | **Done (new)** | Reader with attribution, contents, search, bookmarks, reading progress and lesson links. *forall x* Part I is hosted but withheld. See `TEXTBOOK_LIBRARY.md`. |
| Publication protection | Done | Deny-by-default gate (`lib/publication.js`), a self-auditing public build, and `.vercelignore`. Past questions withheld; originals preserved privately. Remaining exposure: `PAST_QUESTIONS_REMEDIATION.md`. |
| **Accessibility** | **Audited and fixed (new)** | axe WCAG 2.2 AA over 49 scans: about 510 failing elements → 3 exempt. Contrast, focus rings, focus not obscured, tooltip, keyboard-scrollable regions, target size. See `ACCESSIBILITY_AUDIT.md`. Screen readers not yet tested. |
| **Mobile and performance** | **Retested (new)** | Throttled cold load −23% (logo). All 52 lessons have no overflow at 390 px. See `MOBILE_PERFORMANCE.md`. Real devices not tested. |
| Uploads over 3 MB | Designed, not built | `UPLOAD_ARCHITECTURE.md`: signed direct-to-storage uploads with background processing. Needs a bucket and a migration (approval). |
| Real-backend verification | **Not run: blocked** | Needs staging Supabase, a Vercel preview and a capped OpenAI key. Plan: `STAGING_TEST_PLAN.md`. |

## Lessons (all `ai-draft` v1, awaiting academic review)

| Subject | Lessons |
|---|---|
| Mathematics (9) | linear equations, quadratic equations, functions and graphs, trigonometric ratios, limits, introduction to differentiation, differentiation rules, introduction to integration, matrices |
| Statistics (2) | descriptive statistics, probability basics |
| Physics (11) | units and measurement, scalars and vectors, kinematics, Newton's first and third laws, Newton's second law, work–energy–power, momentum, gravitation, waves, electricity and circuits, heat and temperature |
| Chemistry (8) | atomic structure, periodic table, chemical bonding, mole concept, chemical equations, acids and bases, gas laws, chemical equilibrium |
| Biology (7) | cell structure, mitosis and meiosis, photosynthesis, respiration, Mendelian genetics, evolution, ecology |
| Computer science (9) | introduction to computing, binary and data, algorithms, programming basics, variables and data types, conditionals, loops, functions, data structures |
| General studies (4) | science, technology and the scientific method; origin of life; solar system and cosmology; communication skills |
| Logic (1) | logic and critical thinking |
| Engineering (1) | gear trains (Mechanics of Machines pilot) |


Each lesson has:
- concepts, explanations at three levels, worked examples, and 15 questions (checks, practice and a mastery pool);
- flashcards and vault entries;
- at least one interactive visual whose guided tasks were checked automatically to reach the stated values.

**Course links:** the GST 118 map is inferred from past papers and labelled so. The new biology and chemistry lessons were **not** linked to its units, because the official outline could not be verified. Mechanics of Machines is a Recalro course, not tied to any university.

## Testing

| What | Result |
|---|---|
| Unit and build tests (`npm test`) | 56/56 pass, including 3 new textbook tests (only cleared books publish; hosted books need host permission, attribution and changes; chapter neighbours and links) |
| Content validation and build | `library:check` OK; preview build: 52 topics, 1 book; `build:public` OK: 96 files, 0 published topics, 0 cleared books |
| Visual widgets (guided tasks reach stated values) | 0 failures across all subjects (headless Chrome) |
| Layout at 390 px | all blocks of all 52 lessons: 0 overflow |
| Textbook reader journey | 28/28 checks (contents, licence, search, anchors, progress, read at end, no mastery from reading, bookmarks, deep links, focus, published mode hides it) |
| Accessibility | see `ACCESSIBILITY_AUDIT.md` |
| Earlier journeys (new student, maths, GST 118, published-site simulation) | all re-run on 28 December after the accessibility and performance changes: reader 28/28, journeys 1–5 and the published-site simulation all pass (35 checks), with no console errors and no overflow at 320, 390, 768 or 1366 px. Note: the AI-lesson journeys use a mocked server response. |

**Mocks and gaps** (do not read the results above as production readiness):
- Supabase and OpenAI are mocked in server tests, and the signed-in state is stubbed in browser tests.
- No real OpenAI call has been made, and cloud sync has not run against a real database.
- No real phone and no screen reader has been used.

## Licensing position

- **OpenStax** (7 titles): link-only (CC BY-NC-SA).
- ***forall x: Calgary*** (CC BY 4.0): Part I hosted, pending owner clearance. Later chapters are not imported because the book includes material used with permission.
- ***OpenIntro Statistics*** (CC BY-SA): link-only for now; the next candidate for hosting.
- **Active Calculus:** on hold until the edition's licence is confirmed.
- **NOUN:** needs course-by-course verification.
- **Lesson text:** original Recalro writing (AI-assisted, pending review).
- **Permission drafts:** in `PERMISSION_REQUESTS.md`. **None sent.**

## How to run it

```
npm run library:preview   # build drafts and books for local preview
npm start                 # local server → open the workspace → Learn
npm test                  # unit and build tests
npm run library:check     # validate content
npm run build:public      # build and audit the production folder dist/
npm run review -- list    # academic review queue
```

## Decisions needed from the owner

1. **Academic reviewers** for each subject (52 drafts queued).
2. **Clear *forall x: Calgary*** for publication (`TEXTBOOK_LIBRARY.md` §3), or ask for changes.
3. **Staging:** create or approve a staging Supabase project, a Vercel preview and a capped OpenAI key, so that `STAGING_TEST_PLAN.md` can run.
4. **Production steps** in `PRODUCTION_CHANGES.md`, in order. Migration 0003 comes before any deploy.
5. **Past-paper exposure:** the decisions in `PAST_QUESTIONS_REMEDIATION.md` (old deployments, repository visibility, optional history rewrite).
6. **Permission requests:** approve sending (EKSU first).
7. **Push** the branch and open a pull request. Nothing has been pushed.
