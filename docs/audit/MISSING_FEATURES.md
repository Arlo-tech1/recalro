# Recalro: Missing, Incomplete and Placeholder Features

Audit date: 25 December 2026 · Commit `3e50e31`

This document lists everything that is absent, half-built, simulated or broken. Each entry says what exists, what is missing and what a real implementation needs.

**Part A** covers features the product already promises: in its UI, navigation, legal text, README or configuration. **Part B** lists this audit's recommendations, which are *not* existing requirements and are for the product owner to accept or reject.

## Part A: promised but not delivered

### A1. Broken (regressed)

| Feature | What exists | What is missing | Needed for a real implementation | Issue |
|---|---|---|---|---|
| AI daily usage limits | Database table and RPC (migration 0003); privacy policy and README describe limits | Any call from `server.js` | Restore `consumeAiQuota` from commit `83a0841`; confirm migration in production; budget alerts | P0-01 |
| Account deletion | `api/account/delete.js` wrapper; `RecalroAuth.deleteAccount()`; database cascades; privacy policy instructions | The server route (405) and the Settings button | Restore route and UI from `83a0841`; server-only service-role key | P0-02 |
| Upload cap that fits hosting | 12 MB client and server limit | A limit under Vercel's ~4.5 MB body cap | 3–4 MB cap or direct storage upload | P1-04 |
| Honest community copy | Text in `83a0841` ("personal goals", "Private to you") | Lost in the merge; "Join group" and generated members are back | Restore copy, or build real groups | P1-05 |

### A2. Not started

| Feature | Evidence of promise | Needed |
|---|---|---|
| Google sign-in | Button on the auth screen (toast only) | Supabase Google provider, consent screen, redirect handling, account linking; or remove the button |
| Material text extraction (PDF, DOCX, PPT, images/OCR) | Upload accepts these types and shows "Awaiting processing service" | Supabase Storage bucket (owner RLS), extraction worker (server-side PDF/DOCX parsing; OCR for images), size and page limits, progress state, and feeding the text into summaries, vault and tutor |
| Transactional email via custom SMTP | `.env.example` Resend variables; commented SMTP block in `config.toml` | Resend SMTP in Supabase Auth, domain authentication (SPF/DKIM/DMARC), branded templates |
| Security hardening | n/a (baseline expectation) | Static allow-list, security headers, rate limiting, SRI |
| Monitoring | n/a | Error tracking, structured logs, OpenAI cost alerts, uptime check |
| Automated tests and CI | n/a | See TESTING_REPORT §5 |

### A3. Frontend only (screen exists, no data or backend)

| Feature | Current behaviour | Needed |
|---|---|---|
| Quick Practice | Always "No practice questions available" (`R.content.questions = []`) | A question source. Fastest route: the 161 verified past questions, filtered by the student's courses. Long term: a general bank per subject with review workflow. |
| Exam Simulator | Always "No exam questions available" | Same source; reuse the Past Questions CBT engine instead of keeping two exam engines |
| Leaderboards | Always empty; mentions weekly payouts | Server-side XP events, opt-in privacy, cohorts (institution/level), anti-cheat; or remove until then |
| Notifications | In-app sheet; Settings toggles suggest more | Email or web-push reminders for due reviews and streaks; or relabel toggles as "in-app hints" |

### A4. Mock or prototype

| Feature | Current behaviour | Needed |
|---|---|---|
| Study groups | Only on this device; member XP derived from a hash; "Inviting others needs the backend" | `groups`, `group_members`, `invites` tables with RLS; invite links; moderation and reporting; a shared feed. Or reposition as personal goals. |
| Explain It | Keyword heuristic, labelled "not an AI or accuracy assessment" | AI rubric marking through the tutor API (quota-limited), with clear disclaimers |

### A5. Partially complete

| Feature | Works | Missing |
|---|---|---|
| Onboarding | 8-step wizard saves to `profiles.onboarding`; ROR lookup | The answers personalise nothing; institution lists are "prototype reference data" |
| Profile | Name, decorations, avatar | Avatar stored as base64 inside the synced JSON; no storage bucket |
| Settings | Theme, daily goal, privacy toggle, export, reset, sign out | Delete account; real notification channels |
| Cloud sync | Whole state upserted per user | Conflict handling, size limits, relational split for heavy data |
| Study materials | TXT/MD text up to 300 KB | Everything else (see A2) |
| Summaries | Extractive summaries of stored text | AI summaries (optional); summaries of uploaded PDFs |
| Tutor attachments | Image, PDF, DOCX and TXT parsing on the server | Size cap that fits hosting; verification with a real key |
| Written practice | Text answers per paper | Sync, sign-out wipe, marking or model answers |
| Weakness Detector | Flashcard-based weak topics | Past-question attempts (recorded as `t:"pastq"`) are ignored; the "recent mistakes" list reads an empty array |
| Exam Readiness | 4-part score (coverage 30%, practice 35%, review health 20%, consistency 15%) | The practice part only reads `answer` events for a user subject, so it is always 0 for past-question users and the score is capped at 65% |
| Legal pages | Privacy and Terms written for Nigeria | Accuracy against the current build (deletion, AI limits, groups) |

### A6. Backend only

| Feature | Exists | Missing |
|---|---|---|
| MFA (TOTP) | Enabled in `supabase/config.toml` | Enrolment, challenge and recovery-code UI; or disable |

### A7. Blocked

| Feature | Blocker |
|---|---|
| Past-paper PDF library (91 files) | No documented publication permission; third-party watermarks |
| Past-question bank (161 questions) | Same; 43 more items waiting in the review queue |

### A8. Not verified (needs credentials to confirm)

Sign-up, login and "remember me", email confirmation, password reset, cloud sync, AI tutor answers, voice conversation, dictation, server text-to-speech.

## Part B: auditor recommendations (not existing requirements)

Ordered by expected value to Nigerian university students. Effort is for one developer.

| # | Recommendation | Rationale | Effort |
|---|---|---|---|
| R1 | Run Quick Practice, Exam Simulator, Weakness and Readiness from the past-question bank | Turns four weak or empty screens into useful ones using content that already exists | M |
| R2 | Low-data mode, and no hero video on mobile | Mobile data is expensive; the landing page is currently 5 MB+ | S |
| R3 | Offline-capable PWA (manifest plus service worker caching the app shell and the question bank) | Patchy connectivity; home-screen install | M |
| R4 | "Sign out and wipe this device" | Shared phones and cybercafés | S |
| R5 | Reminders by email (and later WhatsApp) | Spaced repetition only works if students come back | M |
| R6 | Course-rep or lecturer contribution portal with rights capture and a review workflow | A sustainable, cleared content supply | L–XL |
| R7 | Server-side event log for XP and attempts | Prerequisite for any leaderboard, cohort analytics or rewards with value | L |
| R8 | Personalisation from onboarding (institution, level, department → course list) | Onboarding data is collected but unused | M |
| R9 | AI generation of flashcards and quizzes from the student's own notes (quota-limited) | Natural extension once material extraction exists | M–L |
| R10 | Accessibility pass (screen readers, 44 px targets, text scaling) | Inclusivity; WCAG 2.2 AA | M |
