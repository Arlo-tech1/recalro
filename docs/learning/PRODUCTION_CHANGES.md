# Production changes required before deploying this work

Status: **documented, not applied.** Nothing here has been run against Supabase, Vercel, GitHub or any production system. Each item needs the owner's explicit approval. Order matters: do them top to bottom.

Last updated 28 December 2026 for branch `feature/intelligent-learning-ecosystem`.

## 0. Verify on staging first

Run `STAGING_TEST_PLAN.md` against a staging Supabase project and a Vercel preview deployment. The local tests use mocks for Supabase and OpenAI and do not establish production readiness.

## 1. Apply the AI daily-quota migration (blocking, before any deploy)

`supabase/migrations/0003_ai_daily_usage.sql`. Full runbook: `MIGRATION_0003_RUNBOOK.md`.

The server **fails closed**: if this branch is deployed before the migration, `/api/tutor`, `/api/teach`, `/api/voice-session`, `/api/transcribe` and `/api/speech` all return 503.

## 2. Set `SUPABASE_SERVICE_ROLE_KEY` on the server only

- **What:** add the key as a server-side Vercel environment variable. Never expose it to the browser or commit it.
- **Why:** `DELETE /api/account/delete` uses the Admin API. Without the key, accounts can't be deleted from Settings.
- **Check:** delete a throwaway test account. Its auth user, `profiles` row and `user_app_state` row must be gone.

## 3. Publication gate: already in the branch, verify on the preview

This replaces the earlier `.vercelignore` proposal; it is now built.

- `vercel.json` sets `buildCommand: node tools/build-public.mjs` and `outputDirectory: dist`. Vercel serves only `dist/`.
- `tools/build-public.mjs` copies only what `lib/publication.js` allows:
  - published lessons;
  - cleared past questions;
  - cleared books.

  It then **audits `dist/`** and fails the build if anything unpublished is present.
- `.vercelignore` is a second layer. It keeps `content/` (drafts and book sources), `private-content/`, docs, tools, tests and migrations from being uploaded at all.
- Current output: 96 files, 8.3 MB, 0 published lessons, 0 cleared past-question collections, 0 cleared PDFs, 0 cleared books.

**Because `content/` is not uploaded, Vercel cannot rebuild the library.** Commit `data/library/` after running `npm run build:public` locally. It holds published content only.

Check on the preview: the URLs in `STAGING_TEST_PLAN.md` §F must return 404.

## 4. What students will see after deploying

No lesson has been academically reviewed, so the published library is empty by design. Students see:
- the search box;
- external textbook chapter links (link-only, verified URLs);
- the clearly labelled AI "Teach me" option;
- an honest "Reviewed lessons are on their way" message.

No draft lesson and no uncleared textbook is reachable. Lessons appear as reviewers approve them (`ACADEMIC_REVIEW_WORKFLOW.md`). The textbook appears when the owner clears it (`TEXTBOOK_LIBRARY.md` §3).

## 5. Security headers

These are now in `vercel.json`: `X-Content-Type-Options`, `Referrer-Policy`, `X-Frame-Options`, `Permissions-Policy` and `Cross-Origin-Opener-Policy: same-origin`, plus `X-Robots-Tag: noindex` on `/data/*`.

Check that the Google sign-in popup still works with `same-origin`. If it doesn't, use `same-origin-allow-popups`.

## 6. Supabase Auth settings (dashboard)

- Minimum password length of 8 or more; enable leaked-password protection if the plan allows.
- Email confirmation on. Site URL and redirect URLs match the production domain.

## 7. Sync change: verify against real Supabase before rollout

`app/cloud-sync.js` uses optimistic concurrency (a conditional update on `updated_at`, merging on conflict). **No schema change.** The merge logic is unit-tested, but it has **not been run against a real Supabase project**: see `STAGING_TEST_PLAN.md` §C.

New synced keys in this branch:
- `learn.reading`: textbook reading progress, one small record per chapter;
- `learn.bookMarks`: textbook bookmarks, at most 50.

## 8. EKSU past papers (owner decision)

The branch withholds all 91 PDFs and 4 question collections (no written permission). The originals are preserved in `private-content/eksu/`. **Exposure remains** on:
- the live site, until this branch is deployed;
- older Vercel deployment URLs;
- git history on both GitHub remotes.

Options and order: `PAST_QUESTIONS_REMEDIATION.md`.

## 9. Not production changes, but decisions pending

- Clear *forall x: Calgary* for publication (`TEXTBOOK_LIBRARY.md`).
- Assign academic reviewers for the 52 draft lessons.
- Send the permission requests in `PERMISSION_REQUESTS.md` (EKSU; NOUN enquiry).
- Uploads above 3 MB need a storage bucket and a migration (`UPLOAD_ARCHITECTURE.md`).
- Push the branch and open a pull request. Nothing has been pushed.
