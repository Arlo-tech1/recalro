# Recalro: Feature Status

Audit date: 25 December 2026 · Commit audited: `3e50e31` (branch `main`, clean working tree)
Companion documents: [RECALRO_MASTER_AUDIT.md](RECALRO_MASTER_AUDIT.md) · [MISSING_FEATURES.md](MISSING_FEATURES.md)

## How to read this document

**Status** follows the categories in the audit brief:

| Status | Meaning used in this audit |
|---|---|
| COMPLETE | Works end to end in the environment that could be tested, with no known functional defect. **This does not mean production-ready.** Most COMPLETE features keep their data only in the browser plus a cloud copy (one shared JSON document) that could not be verified here. |
| PARTIALLY COMPLETE | Core behaviour works, but part of the intended scope is missing or wrong. |
| FRONTEND ONLY | The screen exists, but there is no data source or backend behind it. |
| BACKEND ONLY | Backend or configuration exists, but users cannot reach it. |
| MOCK/PROTOTYPE | Shows simulated or generated behaviour presented as a real feature. |
| BROKEN | Present in the product or its promises, but fails when used. |
| NOT STARTED | Required or promised, with no implementation. |
| BLOCKED | Implemented, but cannot be shipped safely until an outside dependency is resolved (here: publication rights). |
| NOT VERIFIED | Code looks complete, but it could not be run because no credentials exist in this environment (no `.env`, no Supabase or OpenAI keys). |

**Evidence** says how each status was established:

- **R**: runtime-tested in headless Chrome 159 against the local Node server (`server.js`, no backend keys).
- **C**: code inspection only.
- **H**: git history.
- **B**: blocked; needs credentials or a deployed environment.

**Assessment columns:** FE = frontend, BE = backend/API, DB = database, Mob = mobile layout (emulated), Err = error handling, Test = automated tests. Ratings: ✅ adequate · ⚠️ partial or weak · ❌ missing or broken · n/a not applicable · ? not verified.

## Summary counts (67 features)

| Status | Count | Features |
|---|---:|---|
| COMPLETE | 31 | F01, F11, F12, F15, F16, F17, F19, F20, F21, F24–F29, F33, F41–F47, F51, F53, F55, F57, F59–F62 |
| PARTIALLY COMPLETE | 11 | F07, F08, F09, F13, F22, F32, F36, F49, F52, F54, F63 |
| FRONTEND ONLY | 4 | F18, F30, F31, F58 |
| BACKEND ONLY | 1 | F14 |
| MOCK/PROTOTYPE | 2 | F34, F56 |
| BROKEN | 2 | F10, F40 |
| NOT STARTED | 6 | F06, F23, F64, F65, F66, F67 |
| BLOCKED | 2 | F48, F50 |
| NOT VERIFIED | 8 | F02, F03, F04, F05, F35, F37, F38, F39 |

No feature has automated tests (the repository has no test suite), so the Test column is ❌ throughout and is left out of the tables below.

## A. Access and account

| ID | Feature | Status | Ev. | FE | BE | DB | Mob | Err | Notes and evidence |
|---|---|---|---|---|---|---|---|---|---|
| F01 | Marketing landing page | COMPLETE | R | ✅ | n/a | n/a | ✅ | ✅ | No horizontal overflow at any of the 8 widths tested. 0 console errors. Heavy first load: about 5.25 MB on mobile, including a 3.4 MB hero video. `index.html` |
| F02 | Email/password sign-up (username check, terms consent) | NOT VERIFIED | C,B | ✅ | ? | ✅ | ✅ | ⚠️ | `RecalroAuth.signUp` in `app.js` calls the `username_available` RPC, then `auth.signUp` with a confirm redirect. The UI requires 8+ characters with a letter and a number, but Supabase allows 6 (`supabase/config.toml` `minimum_password_length = 6`), so the API can bypass the UI rule. |
| F03 | Log in, "remember me", sign out | NOT VERIFIED | C,B | ✅ | ? | n/a | ✅ | ⚠️ | `app/supabase.js` stores the session in localStorage or sessionStorage depending on "remember me". Sign-out leaves the local workspace cache in place (`recalro-app-v2`); the privacy policy admits this. |
| F04 | Email confirmation | NOT VERIFIED | C,B | ✅ | ? | n/a | ✅ | ⚠️ | `enable_confirmations = true`. Custom SMTP (Resend) is commented out in `supabase/config.toml`, and the email rate is set to 2 per hour. The production mail setup could not be seen. |
| F05 | Password reset and recovery | NOT VERIFIED | C,B | ✅ | ? | n/a | ✅ | ✅ | `?auth=recovery` handling in `bootstrapAuth` (`app.js`). |
| F06 | Google sign-in | NOT STARTED | C | ⚠️ | ❌ | n/a | ✅ | ✅ | The button only shows the toast "Google sign-in isn't connected" (`app.js`). No OAuth provider is configured. |
| F07 | Onboarding wizard (8 steps, institution lookup) | PARTIALLY COMPLETE | C,R | ✅ | ✅ | ✅ | ? | ✅ | `auth/signup-wizard.js` saves to `profiles.onboarding`. The answers are **never used** for personalisation (only shown on Profile). Institution lists in `auth/signup-data.js` are labelled "prototype reference data". `/api/institutions` (ROR proxy) responded 200. |
| F08 | Profile (name, avatar, decorations) | PARTIALLY COMPLETE | C,R | ✅ | ⚠️ | ⚠️ | ✅ | ✅ | The avatar is stored as a base64 data URL inside the synced JSON state (`app/pages-social.js`). There is no storage bucket, so it inflates every sync. |
| F09 | Settings | PARTIALLY COMPLETE | C,R | ✅ | ⚠️ | n/a | ✅ | ✅ | Notification toggles affect in-app hints only. There is no delete-account control, although the privacy policy says there is. |
| F10 | Account deletion | BROKEN | R,H | ❌ | ❌ | ✅ | n/a | ❌ | `api/account/delete.js` re-exports `server.js`, which has no matching route: `DELETE /api/account/delete` returns **405** (tested). `RecalroAuth.deleteAccount` in `app.js` still calls it. The route and its Settings button existed in commit `83a0841` and were **lost in merge `5862790`**. Database cascades are in place (`on delete cascade` in migrations 0001 and 0003). |
| F11 | Data export (JSON) | COMPLETE | C | ✅ | n/a | n/a | ✅ | ✅ | `exportData` downloads the local state as JSON. |
| F12 | Reset learning data | COMPLETE | C | ✅ | n/a | ⚠️ | ✅ | ✅ | Local reset; the next sync overwrites the cloud copy. |
| F13 | Cloud sync of the workspace | PARTIALLY COMPLETE | C,B | ✅ | ✅ | ⚠️ | n/a | ⚠️ | `app/cloud-sync.js` upserts the **whole state** into one `user_app_state` JSONB row, 700 ms after each change. Last write wins, with no conflict detection and no size limit. Two devices can silently overwrite each other's progress. Runtime not verified (no credentials). |
| F14 | Multi-factor authentication | BACKEND ONLY | C | ❌ | ⚠️ | n/a | n/a | n/a | TOTP is enabled in `supabase/config.toml`; there is no enrolment or challenge UI. |

## B. Application shell

| ID | Feature | Status | Ev. | FE | BE | DB | Mob | Err | Notes and evidence |
|---|---|---|---|---|---|---|---|---|---|
| F15 | Navigation: sidebar, mobile tab bar, routing | COMPLETE | R | ✅ | n/a | n/a | ✅ | ✅ | 26 routes × 5 widths = 130 screens, 0 overflow, 0 exceptions. Tab bar shown at ≤767 px (66 px tall, fixed) and hidden at ≥768 px. `app/shell.js` |
| F16 | Theme: light, dark, system | COMPLETE | R | ✅ | n/a | n/a | ✅ | ✅ | Dark survives a reload; "system" follows the emulated OS dark mode; light restores. Stored in `recalro-theme`. |
| F17 | Command palette and search | COMPLETE | C | ✅ | n/a | n/a | ? | ✅ | `R.searchKnowledge`, ⌘K palette in `app/shell.js`. Not exercised at runtime. |
| F18 | Notifications | FRONTEND ONLY | C | ✅ | ❌ | n/a | ✅ | n/a | In-app sheet only. No push, email or scheduled reminders, and no service worker. |
| F19 | Focus mode | COMPLETE | C | ✅ | n/a | n/a | ? | n/a | `app/shell.js` |

## C. Core learning

| ID | Feature | Status | Ev. | FE | BE | DB | Mob | Err | Notes and evidence |
|---|---|---|---|---|---|---|---|---|---|
| F20 | Dashboard | COMPLETE | R | ✅ | n/a | ⚠️ | ✅ | ✅ | `app/dashboard-modern.js`, built from real activity. The older dashboard in `app/pages-home.js` is overridden and is dead code. |
| F21 | Subjects and modules (create, edit, delete) | COMPLETE | R | ✅ | n/a | ⚠️ | ✅ | ✅ | Created a subject through the real dialog; it survived a reload. |
| F22 | Study material upload | PARTIALLY COMPLETE | C | ✅ | ❌ | ❌ | ? | ✅ | Only TXT/MD text is kept (up to 300 KB, stored inside the state JSON). PDF/DOCX/PPT/images keep metadata only and show "Awaiting processing service" (`app/pages-learn.js`). |
| F23 | Document processing (text extraction for materials) | NOT STARTED | C | n/a | ❌ | ❌ | n/a | n/a | No service or storage bucket. (DOCX/PDF extraction exists only for **tutor attachments**, in `server.js`.) |
| F24 | Flashcard creation and management | COMPLETE | R | ✅ | n/a | ⚠️ | ✅ | ✅ | `addCardDialog` in `app/pages-learn.js` |
| F25 | Spaced repetition review (SM-2) | COMPLETE (runs in the browser only) | R | ✅ | n/a | ⚠️ | ✅ | ✅ | Flip, then rate Good: `{ef 2.5, interval 1, reps 1, due +1 day}`, +10 XP, streak 1. Preview intervals: Again 10 min, Hard 1 day, Good 1 day, Easy 2 days. On-screen copy still says "local SM-2 model in this prototype" (`app/pages-study.js`). |
| F26 | Review Center | COMPLETE | R | ✅ | n/a | ⚠️ | ✅ | ✅ | Screen renders; built from card state. |
| F27 | Learning roadmap and milestones | COMPLETE | R | ✅ | n/a | ⚠️ | ✅ | ✅ | A module counts as mastered at ≥80%. |
| F28 | Study planner | COMPLETE | R | ✅ | n/a | ⚠️ | ✅ | ✅ | Calendar, blocks, deadlines. No reminders (see F18). |
| F29 | Knowledge vault | COMPLETE | R | ✅ | n/a | ⚠️ | ✅ | ✅ | Plain text only; no formula rendering. |

## D. Study tools

| ID | Feature | Status | Ev. | FE | BE | DB | Mob | Err | Notes and evidence |
|---|---|---|---|---|---|---|---|---|---|
| F30 | Quick practice | FRONTEND ONLY | R | ✅ | ❌ | ❌ | ✅ | ✅ | Always shows "No practice questions available": it reads `R.content.questions`, which `app/core.js` sets to `[]`. Not connected to the 161 past questions. |
| F31 | Exam simulator | FRONTEND ONLY | R | ✅ | ❌ | ❌ | ✅ | ✅ | Always shows "No exam questions available". Same cause as F30. |
| F32 | Summaries | PARTIALLY COMPLETE | R,C | ✅ | n/a | ⚠️ | ✅ | ✅ | Picks out existing sentences rather than writing new text; the screen says it is "not AI-generated". Works only on stored text (TXT/MD materials, vault). |
| F33 | Read aloud | COMPLETE | C | ✅ | n/a | n/a | ? | ✅ | Uses the browser's built-in speech. |
| F34 | Explain It (teach-back check) | MOCK/PROTOTYPE | C | ✅ | ❌ | n/a | ? | ✅ | A keyword check, labelled "not an AI or accuracy assessment". |

## E. AI features

| ID | Feature | Status | Ev. | FE | BE | DB | Mob | Err | Notes and evidence |
|---|---|---|---|---|---|---|---|---|---|
| F35 | AI tutor chat | NOT VERIFIED | R(partial),C,B | ✅ | ✅ | ⚠️ | ⚠️ | ✅ | Signed out, it shows "Sign in to use Recalro AI." with Retry, and the chat is still saved (tested). With no key, `/api/tutor` returns 503 "AI is not configured yet" (tested). The real AI response could not be tested. Replies appear block by block on a timer rather than streaming from the server. At 320 px the composer placeholder is clipped. |
| F36 | Tutor attachments (image, PDF, DOCX, TXT) | PARTIALLY COMPLETE | C | ✅ | ⚠️ | n/a | ? | ⚠️ | Both client and server allow 12 MB, but Vercel functions reject request bodies above about 4.5 MB. A 3 MB cap was added in `83a0841` and lost in merge `5862790`. |
| F37 | Voice conversation (Realtime, WebRTC) | NOT VERIFIED | C,B | ✅ | ✅ | ✅ | ? | ⚠️ | `/api/voice-session` plus `/api/voice-usage`. The session instructions contain literal `\\n\\n` text (a string-escaping bug in `server.js`). |
| F38 | Dictation (speech to text) | NOT VERIFIED | C,B | ✅ | ✅ | n/a | ? | ✅ | `/api/transcribe` |
| F39 | Server text-to-speech | NOT VERIFIED | C,B | ✅ | ✅ | n/a | ? | ✅ | `/api/speech`, with fallback to the browser's own speech. |
| F40 | AI daily usage limits | BROKEN | C,H | n/a | ❌ | ✅ | n/a | ❌ | Migration `0003_ai_daily_usage.sql` defines `consume_ai_daily_quota` (tutor 50, voice 10, transcribe 20, speech 60 per day), but **nothing in `server.js` calls it**. Enforcement was added in `83a0841` and removed by merge `5862790`. Any signed-in account has unlimited OpenAI usage. |
| F41 | Chat history | COMPLETE | R | ✅ | n/a | ⚠️ | ✅ | ✅ | Stored in `R.state.chats`, so it shares the sync limits of F13. |

## F. EKSU Past Questions

| ID | Feature | Status | Ev. | FE | BE | DB | Mob | Err | Notes and evidence |
|---|---|---|---|---|---|---|---|---|---|
| F42 | Hub and course library | COMPLETE | R | ✅ | n/a (static JSON) | n/a | ✅ | ✅ | Courses GST 112, 116 and 118. Tabs: Courses, PDF Papers, Continue, My Mistakes, Performance. |
| F43 | CBT practice mode | COMPLETE | R | ✅ | n/a | ⚠️ | ✅ | ✅ | GST 118 mixed set of 5: a wrong answer shows "Not quite", highlights the correct option and gives an explanation with a similar-question offer. Finishing goes to results and records the attempt. |
| F44 | CBT exam mode | COMPLETE | R | ✅ | n/a | ⚠️ | ✅ | ✅ | No per-question check. Countdown ran 4:58 → 4:56 → 4:55. Flag toggled `aria-pressed=true`. The submit dialog listed answered, unanswered and flagged counts and time left. Results include an answer review. |
| F45 | Explanations and similar questions | COMPLETE | R | ✅ | n/a | n/a | ✅ | ✅ | All 161 published questions have explanations written by Recalro. |
| F46 | My Mistakes (mastery tracking) | COMPLETE | R | ✅ | n/a | ⚠️ | ✅ | ✅ | Showed "Needs revision 2" with the last wrong answer and the correct one. Mastery rules are in `app/pastq.js` (around lines 95–118). |
| F47 | Performance panel | COMPLETE | R | ✅ | n/a | ⚠️ | ✅ | ✅ | |
| F48 | Past-paper PDF library | BLOCKED | R,C | ✅ | n/a | n/a | ✅ | ✅ | 91 PDFs (58 MB) committed and pushed to GitHub (repository visibility not checked) and served by any deployment of this code. The project's own content report says publication permission is needed for everything. See P0-03. |
| F49 | Written practice | PARTIALLY COMPLETE | C | ✅ | ❌ | ❌ | ? | ✅ | Answers are saved only in localStorage (`recalro_written_paper_<id>`). They are not synced, not marked, and not cleared on sign-out. |
| F50 | Question bank coverage and clearance | BLOCKED | C | n/a | n/a | n/a | n/a | n/a | 161 verified questions across 4 papers and 3 courses (out of about 75 course codes in the source set). 43 items are in the review queue. Rights clearance is outstanding. See [RECALRO_MASTER_AUDIT.md §9](RECALRO_MASTER_AUDIT.md#9-eksu-past-questions-special-audit). |

## G. Insights

| ID | Feature | Status | Ev. | FE | BE | DB | Mob | Err | Notes and evidence |
|---|---|---|---|---|---|---|---|---|---|
| F51 | Analytics | COMPLETE | R | ✅ | n/a | ⚠️ | ✅ | ✅ | Study time is an estimate, and the screen says so. |
| F52 | Weakness detector | PARTIALLY COMPLETE | R,C | ✅ | n/a | ⚠️ | ✅ | ✅ | `R.weakTopics` (`app/core.js`) counts only `review` and `answer` events. Past-question attempts are recorded as `t: "pastq"`, so **they are ignored**. The "recent mistakes" list reads the empty `R.content.questions`. |
| F53 | Memory center | COMPLETE | R | ✅ | n/a | ⚠️ | ✅ | ✅ | Forgetting-curve prediction (0.9^(days/stability)). |
| F54 | Exam readiness | PARTIALLY COMPLETE | C | ✅ | n/a | ⚠️ | ✅ | ✅ | `R.readiness` weights practice accuracy at 35%, using only `answer` events for a user subject. Quick Practice is empty and past questions are not linked to subjects, so **that part is always 0 and the score cannot exceed 65%**. |
| F55 | Weekly reports | COMPLETE | R | ✅ | n/a | ⚠️ | ✅ | ✅ | In-app only; no email. |

## H. Community and rewards

| ID | Feature | Status | Ev. | FE | BE | DB | Mob | Err | Notes and evidence |
|---|---|---|---|---|---|---|---|---|---|
| F56 | Study groups | MOCK/PROTOTYPE | C,H | ✅ | ❌ | ❌ | ✅ | n/a | Exists only on this device ("Inviting others needs the backend"). Group pages show member XP derived from a hash, i.e. invented. Uses "Join group" wording that the Terms of Service contradict ("Shared membership… not available"). The honest copy from `83a0841` was lost in merge `5862790`. |
| F57 | Weekly challenges | COMPLETE | R | ✅ | n/a | ⚠️ | ✅ | ✅ | Personal; rewards are claimed in the browser. |
| F58 | Leaderboards | FRONTEND ONLY | R | ✅ | ❌ | ❌ | ✅ | ✅ | Always empty (`C.peers = []`). The screen says "Weekly payouts need backend verification". |
| F59 | Daily quests and custom quests | COMPLETE | R | ✅ | n/a | ⚠️ | ✅ | ✅ | Past-question answers count toward quests (`R.isAnswer`). |
| F60 | Achievements | COMPLETE | R | ✅ | n/a | ⚠️ | ✅ | ✅ | 12 achievements. One social achievement ("Join a study group") depends on the mock groups. |
| F61 | Reward store and gems | COMPLETE | R | ✅ | n/a | ⚠️ | ✅ | ✅ | Calculated in the browser, so a user can edit their own balance. Acceptable only while nothing has real value. |
| F62 | XP, levels and streaks | COMPLETE | R | ✅ | n/a | ⚠️ | ✅ | ✅ | Calculated in the browser (same caveat as F61). |

## I. Platform and operations

| ID | Feature | Status | Ev. | FE | BE | DB | Mob | Err | Notes and evidence |
|---|---|---|---|---|---|---|---|---|---|
| F63 | Legal pages (privacy, terms) | PARTIALLY COMPLETE | C | ✅ | n/a | n/a | ? | n/a | `privacy.html` promises "Settings → Account → Delete account" and says Recalro will "enforce AI usage limits". Neither exists in the current code. |
| F64 | Security hardening (headers, rate limits, file allow-list) | NOT STARTED | R | n/a | ❌ | n/a | n/a | n/a | The only security header is `X-Content-Type-Options`. No rate limiting. The whole repository root is served as static files. |
| F65 | Error monitoring and product analytics | NOT STARTED | C | ❌ | ❌ | n/a | n/a | n/a | No Sentry, PostHog, Vercel Analytics or similar; `console` only. |
| F66 | Automated tests and CI | NOT STARTED | C | ❌ | ❌ | ❌ | ❌ | n/a | Only `npm run check`, which syntax-checks 2 files. No workflows. |
| F67 | Transactional email (custom SMTP) | NOT STARTED | C | n/a | ❌ | n/a | n/a | n/a | Resend SMTP is commented out in `supabase/config.toml`. `.env.example` lists Resend variables that no code uses. |
