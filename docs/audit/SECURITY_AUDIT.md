# Recalro: Security and Privacy Audit

Audit date: 25 December 2026 · Commit `3e50e31`

## Scope and method

What was done:

- Code review of `server.js`, `api/*`, `app.js`, `app/*.js`, `supabase/migrations/*`, `supabase/config.toml`, `.gitignore` and `.env.example`.
- A secret scan of all tracked files and the **full git history**, looking for OpenAI keys, Supabase secret keys, JWTs, Resend keys, AWS keys and private-key blocks.
- Non-destructive HTTP probes against a local `server.js` started for the audit with no credentials.

What was **not** done:

- No requests to production (`recalro.vercel.app`).
- No access to the Supabase dashboard or database, and no Vercel environment inspection.
- No load or denial-of-service testing and no attempts against real accounts.

No secret values are reproduced in this document.

## Severity scale

- **Critical**: exploitable now with direct financial, legal or personal-data impact.
- **High**: serious weakness likely to be exploited, or a compliance breach.
- **Medium**: a weakness that needs other conditions to cause harm.
- **Low**: hardening or hygiene.

## Findings

### S-01 · Critical · AI usage limits removed; unlimited OpenAI spend per account

- **Evidence.** `supabase/migrations/0003_ai_daily_usage.sql` creates `recalro_ai_daily_usage` and `consume_ai_daily_quota`.
  - `server.js` never calls it. A search for `consume_ai_daily_quota` or `quota` in `server.js` finds nothing.
  - `git show 83a0841:server.js` contains `consumeAiQuota()`, which calls the RPC, fails closed and returns 429 `DAILY_AI_LIMIT`.
  - Merge commit `5862790` ("Merge target repo history and publish current Recalro work") removed it, together with the delete route and the 3 MiB upload cap (net −71 lines in `server.js`).
- **Impact.** Every endpoint only requires a valid Supabase session: `/api/tutor`, `/api/speech`, `/api/transcribe`, `/api/voice-session` and `/api/voice-usage`.
  - Sign-up is open to anyone with an email address, so one scripted account can generate unlimited OpenAI charges.
  - Realtime voice sessions are the most expensive.
- **Also missing:** no per-IP or per-user rate limiting of any kind.
- **Fix.**
  - Restore `consumeAiQuota` from `83a0841`.
  - Confirm migration 0003 is applied in production. This could not be verified here.
  - Add an IP-based limit for unauthenticated routes.
  - Set an OpenAI project spending cap as a backstop.
- **Acceptance.** The 51st tutor call in a UTC day returns 429 with `DAILY_AI_LIMIT`. If the RPC is unavailable, the AI routes return 503 (fail closed).

### S-02 · Critical (legal) · Copyrighted exam papers published without clearance

- **Evidence.**
  - `past-papers/` holds 91 PDFs (58 MB), tracked by git. `git ls-files past-papers | wc -l` returns 91.
  - The repository has been pushed to a GitHub remote (`origin`), so the papers live in the remote's history. Whether that repository is public could not be checked from here.
  - The papers are served at `/past-papers/<hash>.pdf` by any deployment.
  - `data/pastq/*.json` publishes 161 question texts with answer keys.
  - The internal report in `private-content/eksu/REPORT.md` (gitignored, not quoted beyond this) records that publication permission is required for all material.
  - `private-content/eksu/approvals.json` records two collections as "published at owner request (pre-clearance, owner accepted risk)".
  - Several PDFs carry third-party seller watermarks. One PDF's metadata title names an outside study group.
- **Impact.** Copyright and institutional-relationship risk for EKSU and for the sellers whose scans these are. Removing the files later does not remove them from git history or from forks and clones.
- **Fix.** This is an owner and legal decision, not an engineering one:
  - **Either** obtain written permission and document it,
  - **or** stop serving the files, move any retained copies to access-controlled storage, and rewrite git history. Rewriting history needs a force-push, so it is the owner's call.
- **Acceptance.** Written clearance is on file for every published item, **or** no paper or question text from an uncleared source is reachable through the deployment or the default branch.

### S-03 · High · Account deletion broken; privacy policy promises it

- **Evidence.**
  - Probing the local server, `DELETE /api/account/delete` returned 405 "Method not allowed."
  - `app.js` `RecalroAuth.deleteAccount` re-authenticates and then calls this route.
  - There is no button in Settings.
  - `privacy.html` tells users to use "Settings → Account → Delete account".
- **Impact.** Users cannot exercise erasure. Nigeria's NDPA 2023 and GDPR (for any EU users) give them that right, and the published policy is false.
- **Fix.** Restore the route from `83a0841`: recent-auth check, then service-role `auth.admin.deleteUser`. Restore the Settings control. Confirm `SUPABASE_SERVICE_ROLE_KEY` is set **only** as a server-side variable on Vercel. Cascades already exist on `profiles`, `user_app_state` and `recalro_ai_daily_usage`.
- **Acceptance.** After deletion, the user cannot sign in, their rows are gone, and the local cache is cleared on that device.

### S-04 · High · Static server exposes the repository (and private folders in development)

- **Evidence.** `server.js` serves `PUBLIC_DIR = __dirname` (the repository root) and blocks only dot-segments and `/supabase`. Local probes returned 200 for:
  - `/server.js`, `/package.json`, `/README.md`, `/tools/pilot-server.js`
  - `/Recalro_Complete_Starter.zip`, `/assets/recalro-phases-1-3-updated.zip` (an old copy of the source)
  - `/private-content/eksu/REPORT.md`, `/private-content/eksu/REVIEW-QUEUE.md`
  - `/the-pdf/<file>.pdf`
- **Why it matters.**
  - `the-pdf/` and `private-content/` are gitignored, so they are not deployed. But `npm run dev` binds to **all network interfaces** (`*:8765` observed), so anyone on the same Wi-Fi can download the private source library while the server runs.
  - That library includes a scan identified in the project's own inventory as containing a student's name and matric number.
  - In production, every tracked file (source, tooling, archives, design files) is downloadable.
- **Fix.**
  - Serve from an explicit allow-list or a dedicated `public/` directory.
  - Bind development to `127.0.0.1`.
  - Deny `private-content`, `the-pdf`, `tools`, `design`, `docs`, `*.zip` and `*.md`.
- **Acceptance.** Requests for any of the paths above return 404 locally and in production.

### S-05 · High · No security headers

- **Evidence.** Responses to `/` carry only `Content-Type`, `Content-Length` and `X-Content-Type-Options`. There is no `vercel.json` adding headers.
- **Missing:** Content-Security-Policy, Strict-Transport-Security, frame-ancestors / X-Frame-Options (clickjacking), Referrer-Policy and Permissions-Policy. Permissions-Policy matters because the app uses the microphone.
- **Also:** supabase-js is loaded from jsDelivr without Subresource Integrity, so a compromised CDN could steal session tokens.
- **Fix.** Add headers in `server.js` or `vercel.json`. Pin supabase-js with SRI or self-host it.

### S-06 · Medium · Weak server-side password policy

- **Evidence.** The UI requires 8+ characters with a letter and a number. `supabase/config.toml` has `minimum_password_length = 6`, no strength requirement, and `secure_password_change = false`.
- **Impact.** Anyone calling the Supabase Auth API directly can set a 6-character password.
- **Fix.** Raise the policy in the Supabase project and turn on leaked-password protection if the plan allows it.

### S-07 · Medium · Data left on shared devices

- **Evidence.**
  - Sign-out keeps `recalro-app-v2` (the full workspace, including tutor chats) in localStorage.
  - Written-practice answers are stored under `recalro_written_paper_<id>`, which is **not tied to any user**.
  - Students in Nigeria often share phones and use cybercafé computers.
- **Fix.** Offer "Sign out and remove data from this device" (or make it the default). Namespace or clear the written-practice keys on sign-out.

### S-08 · Medium · Client-side scoring and gamification

- **Evidence.** XP, gems, streaks, achievements and past-question scoring are all calculated in the browser (`app/core.js`, `app/pastq.js`). Answer keys ship in public JSON.
- **Impact.** No harm today, because everything is personal. It becomes a fraud problem the moment leaderboards, payouts, certificates or rankings carry value.
- **Fix.** Move scoring and rewards to the server before any competitive or valuable feature launches.

### S-09 · Medium · Upload size mismatch (availability)

- **Evidence.** The tutor accepts files up to 12 MB (client and server), but Vercel function request bodies are limited to about 4.5 MB. The 3 MiB cap from `83a0841` was lost in the merge.
- **Impact.** Large files fail with a platform error instead of a clear message.

### S-10 · Low · Errors not caught around the auth fetch

- **Evidence.** `requireSupabaseUser` in `server.js` calls `fetch()` with no `try/catch`. If Supabase cannot be reached, the request is handled by the generic error path, which looks like it returns a 500.
- **Fix.** Catch the error and return 503.

### S-11 · Low · Internal notes published

- **Evidence.** `data/pastq/paper-library.json` exposes reviewer `notes` and quality grades for each paper.
- **Fix.** Strip internal fields during export.

### S-12 · Low · Unused secret variables

- **Evidence.** `.env.example` lists `RESEND_API_KEY` and `RESEND_FROM_EMAIL`, but no code reads them. That invites keys being set where nothing needs them.

## Positive findings

- **No secrets in the repository or its history.** The scan matched no OpenAI, Supabase-secret, Resend, AWS or private-key patterns. `.env` was never committed, and `.gitignore` covers `.env`, `.env.*`, `the-pdf/` and `private-content/`.
- **`/api/config` hands out only the publishable key.** It checks the `sb_publishable_` prefix or the anon JWT role before returning anything.
- **Row-level security is on.** `profiles` and `user_app_state` allow select, insert and update on your own row only, and anon grants are revoked. `username_available` is a narrowly scoped `security definer` function.
- **The privacy-flagged scan is excluded.** It was removed from the public PDF library at export (verified: its hash is not among the 91 published files).
- **No exploitable XSS found in the tutor's Markdown renderer.** `R.md` in `app/tutor.js` escapes HTML first and allows only `http(s)` and `#/app` links. Not fuzz-tested.
- **Path traversal is blocked.** `/.git/config`, `/.env.example`, `/supabase/config.toml` and `..`-encoded paths returned 403 or 404.

## Privacy compliance gaps (NDPA 2023 / GDPR orientation; not legal advice)

1. Erasure is promised but not possible (S-03).
2. The privacy policy states AI limits that are not enforced, and the Terms contradict the study-group UI (see [PRODUCTION_READINESS.md](PRODUCTION_READINESS.md)).
3. There is no record of a data-processing basis for sending student content to OpenAI beyond the policy text. No age gate exists, only "permission from a parent or guardian" wording, and many first-year students may be under 18.
4. There is no retention schedule for `user_app_state` or the usage table.
5. A source scan containing a student's personal data sits in a working folder that the development server exposes to the local network (S-04).
