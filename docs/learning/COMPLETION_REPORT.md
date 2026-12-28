# Learning ecosystem completion: report against the two briefs

> **Update, 2026-12-28:** the past papers and question collections are public again by the site owner's decision, without written permission on file. See `PAST_QUESTIONS_REMEDIATION.md`.

Date: 28 December 2026 · Branch `feature/intelligent-learning-ecosystem` (12 commits ahead of `main`).

**Nothing has been pushed, deployed, published or sent.** No production database, Vercel setting, GitHub setting or environment variable was changed.

## Brief 1: completion, content expansion and production preparation

| # | Item | Outcome |
|---|---|---|
| 1 | Branch and content protection | Done. Work is on the feature branch. A deny-by-default publication gate (`lib/publication.js`) is enforced in three places: the server, a public build that audits its own `dist/` output, and the tests. `.vercelignore` is a second layer, not the only one. Only code, config, tests, docs and draft content are committed; private originals stay in gitignored `private-content/`. |
| 2 | 40–60 meaningful draft lessons | **46 new lessons (52 in total)** across maths, statistics, physics, chemistry, biology, computer science, GST, logic and engineering. Each has 15 questions, worked examples and an interactive visual whose tasks were checked automatically. **All are unreviewed AI drafts and none is published.** Every topic named in the brief has a lesson. Thermodynamics is covered at introductory level (heat, temperature and the first law). |
| 3 | Built-in textbooks | Reader built (attribution, contents, search, bookmarks, progress, lesson links). **Hosted:** *forall x: Calgary* Part I (CC BY 4.0), withheld until the owner clears it. **Linked externally:** OpenStax ×7 (NC), OpenIntro Statistics. **Awaiting verification or permission:** Active Calculus (conflicting licence), NOUN (course by course). **Not imported or rejected:** Siyavula branded (ND), Wikibooks (quality), public-domain titles (Nigerian status unchecked). See `TEXTBOOK_LIBRARY.md`. |
| 4–8 | Exam Readiness, Quick Practice, Exam Simulator, Save as Lesson, Teach-me | Done (earlier commits `f399429`, `b196c4d`). |
| 9 | Real-backend verification | **Not run: blocked on dependencies.** Needs a staging Supabase project, a Vercel preview and a capped OpenAI key. Plan with 21 cases: `STAGING_TEST_PLAN.md`. Mocked tests do not establish production readiness. |
| 10 | 3 MB upload limit | Architecture proposed (signed direct-to-storage uploads with background processing): `UPLOAD_ARCHITECTURE.md`. Not built: needs a storage bucket and a migration. |
| 11 | Past-question risk | Safeguards on the branch. Remaining exposure on the live site, old Vercel deployments and git history is documented, with options: `PAST_QUESTIONS_REMEDIATION.md`. Nothing deleted; the live site is unchanged. |
| 12 | Academic review workflow | Done. Never auto-publishes. Reviewer guide: `ACADEMIC_REVIEW_WORKFLOW.md`. |
| 13 | Accessibility (WCAG 2.2 AA) | Automated and scripted audit with fixes: about 510 failing elements → 3 exempt. See `ACCESSIBILITY_AUDIT.md`. Screen readers not tested. |
| 14 | Mobile and performance | Throttled retest; first load −23%; all lessons free of overflow at 390 px. See `MOBILE_PERFORMANCE.md`. Real devices not tested. |
| 15 | Migration 0003 | Runbook prepared, not executed: `MIGRATION_0003_RUNBOOK.md`. **It must be applied before deploying**, or every AI feature returns 503. |
| 16 | Report and docs | This file; `DEVELOPMENT_PROGRESS.md`, `IMPLEMENTATION_ROADMAP.md`, `GUIDED_LEARNING_ARCHITECTURE.md` and `PRODUCTION_CHANGES.md` updated. |

## Brief 2: interactive courseware

| Requirement | Outcome |
|---|---|
| Verify curricula before linking to institutions | GST 118 is labelled "inferred from past papers". New biology and chemistry lessons were **not** linked to its empty units, because the official outline could not be verified. Mechanics of Machines is a Recalro course, not tied to any university. |
| Course workspace | Done (`4a95517`): curriculum, progress, continue, bookmarks, readiness. |
| Visual teaching and simulations with assumptions | 8 reusable widgets (SVG and KaTeX), each with stated assumptions, guided tasks, a static alternative and reduced-motion support. The build rejects graph slider names that clash with the expression parser. |
| Search leads into learning | Search → best lesson → course; textbook sections → chapter → practice lesson. |
| Progress at every level; no mastery from watching or reading | Visuals and textbook reading record only viewing or reading. Mastery comes only from answered questions (tested for the reader). |
| Extend, don't rebuild | One engine extended throughout; architecture docs updated. |

## Approvals needed (nothing below has been done)

1. **Academic reviewers** for 52 draft lessons. Suggested first: GST, then 100-level maths and physics.
2. **Clear *forall x: Calgary*** for the live site, or request changes.
3. **Staging access**: a Supabase project, a Vercel preview with environment variables, and a capped OpenAI key. Then run the staging plan.
4. **Production, in order:** migration 0003 → service-role key → deploy this branch → Supabase Auth settings.
5. **Past papers:** old Vercel deployments, repository visibility, and (optionally, irreversibly) a git history rewrite.
6. **Send permission requests** (EKSU first; the NOUN enquiry).
7. **Uploads:** approve a storage bucket and a migration if larger uploads are wanted.
8. **Push** the branch and open a pull request.

## Honest limits

- No lesson has been checked by an academic. The drafts may contain errors.
- No real Supabase, OpenAI or phone has been used in testing.
- The textbook importer handles one book's LaTeX macros. Each new book needs its own conversion and a line-by-line read.
