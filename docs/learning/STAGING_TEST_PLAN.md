# Real-backend verification: staging test plan

Status: **not run. Blocked on dependencies the owner must provide or approve** (section 1). Everything tested so far runs locally against **mocks**: `tests/server.test.js` stubs Supabase and OpenAI with `fetch` mocks. Those tests show the server's own logic is right; for example, a quota failure returns 503 before any OpenAI call. They do **not** show that the real Supabase project, real migrations, real OAuth or real OpenAI calls work. Nothing in this branch has been verified against production, and nothing should be described as production-ready until this plan passes.

Rules for running it:
- Use test accounts only, never a real student's account.
- Don't touch the production database.
- Use a separate staging project.

## 1. Dependencies (report before proceeding)

| Need | Why | Cost | Who |
|---|---|---|---|
| A **staging Supabase project** (or a Supabase branch) | Apply migrations 0001–0003 and test auth, RLS, sync, quotas and deletion without risk to students | Free tier is enough for testing. Branching may need a paid plan. | Owner creates it, or approves creating it |
| Staging `SUPABASE_URL`, anon/publishable key, and **service-role key** | Server env for a preview deployment. The service role is needed for account deletion. | None | Owner (set in Vercel preview env, never committed) |
| A **Vercel preview deployment** of this branch, pointed at staging | Tests the real `dist/` output, headers, serverless routes and the 4.5 MB body limit | None on the current plan | Owner approves deploying a preview |
| An **OpenAI API key with a hard monthly cap** (for example a separate project key with a low limit) | Tutor, Teach-me, voice, transcription and speech make paid calls | Small but real. Running every AI test once is a few dozen requests. | Owner approves the spend |
| Google OAuth client with the preview URL as an authorised redirect | Google sign-in | None | Owner |
| SMTP (or Supabase's built-in mail, which is rate-limited) | Sign-up confirmation and password-reset emails | None or provider cost | Owner |
| 2–3 **test accounts** on mailboxes the team controls | Two-device sync, deletion | None | Tester |

## 2. Test cases

Record each result as **pass / fail / blocked**, with the date, the build commit and evidence (a screenshot or response body). Never paste keys or tokens into the record.

### A. Migrations and database (staging)
1. Apply 0001, 0002 and 0003 in order on an empty staging project. `schema_migrations` lists all three.
2. RLS: as user A, try to read user B's `profiles` and `user_app_state` rows over REST. Expect no rows or a permission error.
3. Quota RPC: follow `MIGRATION_0003_RUNBOOK.md` step C (allowed, unknown feature refused, anonymous caller refused, table not directly readable).

### B. Authentication
4. Email sign-up → confirmation email arrives → link signs in on the preview domain.
5. Password sign-in, sign-out, and password reset email → new password works.
6. Google sign-in in a popup works with `Cross-Origin-Opener-Policy: same-origin` (from `vercel.json`). If it fails, switch to `same-origin-allow-popups` and retest.
7. Username claim (0002): a second account cannot take the same username.

### C. Sync (`app/cloud-sync.js`, optimistic concurrency)
8. New user: the first save inserts a `user_app_state` row.
9. Two browsers, same account: study offline in both, reconnect both. Progress from both survives, merged per `app/state-merge.js`.
10. Lesson progress, saved AI lessons, lesson bookmarks, textbook reading progress (`learn.reading`) and textbook bookmarks (`learn.bookMarks`) all survive a sync round-trip.
11. A large state (many AI lessons) stays under the 1.5 MB warning. AI lessons are pruned to 12 generated plus 20 saved.

### D. AI routes (paid calls, so keep each to one or two requests)
12. `/api/tutor`: a text question answers 200. Image (under 3 MB), PDF (under 3 MB), TXT and DOCX attachments each work. A 3.5 MB file is refused in the browser with a clear message.
13. `/api/teach`: a topic produces a lesson. Teach-me from a saved tutor conversation works. Each one decrements the tutor quota by one.
14. `/api/voice-session`, `/api/transcribe` and `/api/speech` each work once.
15. **Limit reached:** set the test user's tutor counter to the limit with the service role:

    ```sql
    update recalro_ai_daily_usage set request_count = 50
    where user_id = '<test user>' and feature = 'tutor' and usage_date = (now() at time zone 'utc')::date;
    ```

    Then ask the tutor. Expect a 429 with "today's limit" in the app and **no** OpenAI request in the usage dashboard.
16. **Fail closed:** on the preview only, point `SUPABASE_URL` at an unreachable host. AI routes return 503 and make no OpenAI call. Restore it afterwards.

### E. Account deletion
17. Settings → delete account (throwaway user). The auth user, `profiles`, `user_app_state` and quota rows are all gone (cascade). Signing in again fails.

### F. Publication on the real host
18. Preview URL: `/data/library/index.json` loads; `/data/library-preview/index.json` is **404**; `/content/library/sources.json` is **404**; `/past-papers/<any>.pdf` is **404**; `/data/library/books/forallx-calgary/arguments.json` is **404** (book not cleared); `/docs/…` and `/tools/…` are **404**.
19. Response headers on `/` include `X-Content-Type-Options`, `Referrer-Policy`, `X-Frame-Options`, `Permissions-Policy` and `Cross-Origin-Opener-Policy`. `/data/*` carries `X-Robots-Tag: noindex`.
20. The library home on the preview shows the "Reviewed lessons are on their way" state (no published lessons), external further-reading links, and no draft lesson or textbook.

### G. Mobile (real devices)
21. On a real mid-range Android phone (Chrome) and an iPhone (Safari), over mobile data: sign in, open a lesson, use an interactive visual, answer a check, read a textbook chapter, and come back the next day to continue. Local performance numbers are in `MOBILE_PERFORMANCE.md`; real devices have not been tested.

## 3. Exit criteria

Every case passes, or has an accepted, written exception. The record is attached to the pull request. Only then deploy to production, in the order given in `PRODUCTION_CHANGES.md`.
