# Recalro: Master Audit

**Audit date:** 25 December 2026
**Repository:** `recalro` · branch `main` · commit `3e50e31` ("Add written practice for past-paper PDFs") · working tree clean · 58 commits
**Type of audit:** investigation and reporting only. No application code, database, environment variable, deployment or remote was changed. The only files added are the ten Markdown reports in `docs/audit/`. They are not committed.

| Document | Purpose |
|---|---|
| [EXECUTIVE_SUMMARY.md](EXECUTIVE_SUMMARY.md) | One-page answer for decision makers |
| [FEATURE_STATUS.md](FEATURE_STATUS.md) | All 67 features, status and evidence |
| [MISSING_FEATURES.md](MISSING_FEATURES.md) | Gaps, mocks and placeholders, and what each needs |
| [BACKEND_INTEGRATION_STATUS.md](BACKEND_INTEGRATION_STATUS.md) | APIs, database and integration matrix |
| [SECURITY_AUDIT.md](SECURITY_AUDIT.md) | Security and privacy findings with severity |
| [MOBILE_UX_AUDIT.md](MOBILE_UX_AUDIT.md) | Responsive, touch and performance results |
| [TESTING_REPORT.md](TESTING_REPORT.md) | Every test run, results, and what could not be tested |
| [PRODUCTION_READINESS.md](PRODUCTION_READINESS.md) | Launch gates and checklist |
| [DEVELOPMENT_ROADMAP.md](DEVELOPMENT_ROADMAP.md) | Phased plan with effort estimates |

---

## 1. Method and limits

**Evidence used:**

1. Reading of every application source file (server, API wrappers, 22 front-end scripts, auth wizard, Supabase migrations and config, content-pipeline tooling, data files).
2. Git history, including tracing a regression to a specific merge.
3. Static checks: syntax check and secret scan.
4. HTTP probes against a local `server.js` with **no credentials**.
5. Headless Chrome 159 sessions using emulated devices: 8 marketing widths, 130 workspace screens, 14 functional flows, and throttled performance runs.

**Limits.** No `.env` exists and no production systems were touched. Therefore:

- Sign-up, login, email, cloud sync and every OpenAI-backed feature are **NOT VERIFIED**.
- The production Supabase project and Vercel configuration were **not inspected**.
- No real iOS or Android device was used. Every mobile result is emulation.

Where a statement rests on code reading alone, this report says so.

**Temporary artefacts.** These are test scripts, screenshots and JSON results in the session scratch folder, outside the repository. The local server and headless Chrome started for the audit were stopped at the end.

## 2. What Recalro is today (architecture)

- **Front end.** A vanilla HTML/CSS/JS single-page app with no build step and no dependencies.
  - `index.html` loads 13 stylesheets and 22 scripts individually.
  - The hash router serves `#/app/<page>`, and pages register through `R.page(id, def)` on a global `window.R`.
- **Back end.** One Node `http` server (`server.js`, 320 lines). On Vercel, each `api/*.js` is a one-line `require('../server')`.
  - It proxies OpenAI (Responses API, transcription, speech, Realtime voice) and the public ROR institution API.
  - It serves the repository root as static files.
- **Data.** Supabase Auth plus two tables (`profiles`, `user_app_state`).
  - All learning data (subjects, cards, review schedule, materials text, planner, vault, chats, XP, attempts) is a single JSON document per user. It is cached in `localStorage` and upserted to Supabase 700 ms after any change.
  - The past-question bank is static JSON under `/data/pastq/`.
- **Content pipeline.** Python and Swift OCR tools in `tools/content-pipeline/`. Private sources sit in gitignored `the-pdf/` and `private-content/`.

This architecture is simple and fast to iterate on, which is a real strength at this stage. Its weak points are server authority (almost everything is trusted from the client) and multi-device data integrity.

## 3. Headline findings

1. **A merge silently undid launch-readiness work.**
   - Commit `83a0841` ("Implement launch readiness updates") added AI quota enforcement, an account-deletion API and Settings button, a 3 MiB upload cap that fits Vercel, honest community copy, and a production-setup section in the README.
   - Merge `5862790` (12 Dec 2026) dropped all of it (`server.js` −71 lines).
   - The privacy policy still describes the removed features.
   - This is the single most important finding: the project *looks* closer to launch than it is.
2. **Exam papers are published without rights clearance.** 91 EKSU past-paper PDFs (58 MB) and 161 question texts with answers are committed to the GitHub repository and served publicly. The project's own content report says permission is needed for everything. Two collections are recorded as published "pre-clearance, owner accepted risk".
3. **The core study loop works well locally.** Subjects, flashcards with SM-2 scheduling, the roadmap, planner and vault, the dashboard and insights, and above all the **Past Questions CBT** (practice and exam modes, timer, flags, explanations, similar questions, mastery-based mistake notebook) all ran correctly in testing. Mobile layout was clean on all 130 emulated screens.
4. **Several prominent features have nothing behind them.** Quick Practice and Exam Simulator are permanently empty. Study groups invent members. Leaderboards are empty. Material uploads other than TXT/MD are discarded. Google sign-in is a toast. Exam Readiness and Weakness Detector ignore past-question practice.
5. **No safety net.** No automated tests, CI, error monitoring, rate limiting or security headers. The production backend configuration is unverified.

## 4. Mock, placeholder and dead-code inventory (§4 of the brief)

| # | Item | Location | What it does now | What a real implementation needs |
|---|---|---|---|---|
| 1 | Sample content arrays emptied | `app/core.js` (`C.subjects = []; C.cards = []; C.vault = []; C.questions = []; C.groups = []; C.groupFeed = []; C.peers = [];`) | Sample data is defined and then wiped, so it is dead code | Delete the samples. Connect Quick Practice and Exam Simulator to the real past-question bank, or a new general bank. |
| 2 | Quick Practice / Exam Simulator | `app/pages-study.js` | Empty states only | A question source (start with `data/pastq`), per-subject linking, and `answer`/`exam` events |
| 3 | Study groups | `app/pages-social.js` | Exist only on this device; member XP generated from a hash; "Join group" copy | Either hide/relabel as "personal goals" (as `83a0841` did) or build groups, membership and invites tables with RLS |
| 4 | Leaderboards | `app/pages-social.js` | Always empty (`C.peers = []`); mentions "weekly payouts" | Server-side XP events, privacy opt-in, anti-cheat; or remove |
| 5 | Google sign-in | `app.js` | Toast "Google sign-in isn't connected" | Supabase Google provider plus redirect handling, or remove the button |
| 6 | Material processing | `app/pages-learn.js` | "Awaiting processing service… isn't connected in this prototype" | Storage bucket, extraction worker (PDF/DOCX/PPT/OCR), size limits |
| 7 | Explain It | `app/pages-study.js` | Keyword check, labelled "not an AI or accuracy assessment" | An AI rubric through `/api/tutor` with quota, or keep it labelled honestly |
| 8 | Summaries | `app/pages-study.js` | Extractive, labelled "not AI-generated" | Optional AI summary through quota-limited API |
| 9 | Local tutor fallback `composeAnswer` | `app/tutor.js` | Dead code (never called) with an "AI provider not connected" notice | Delete |
| 10 | Demo past-question bank | `app/pastq-data.js` (22 KB) | Loaded, then cleared by `pastq.js` | Delete (and remove it from `index.html`) |
| 11 | Old dashboard | `app/pages-home.js` (dashboard page) | Overridden by `dashboard-modern.js` | Delete |
| 12 | Prototype wording on screen | `app/pages-study.js` ("local SM-2 model in this prototype"), `app/pages-learn.js` | Visible to students | Replace with product copy |
| 13 | Institution lists | `auth/signup-data.js` ("prototype reference data") | Static sample lists plus ROR lookup | A curated Nigerian institution list; use the data for personalisation |
| 14 | Orphan and stale files | `styles.css` (not loaded), `Recalro_Complete_Starter.zip`, `assets/recalro-phases-1-3-updated.zip` (7.7 MB old source), `design/` (9.5 MB, publicly served) | Bloat and exposure | Remove from the deployed tree (owner decision; the audit deleted nothing) |
| 15 | Simulated streaming | `app/tutor.js` | Reveals a finished answer block by block | Server-sent events from the Responses API (optional) |
| 16 | Notifications | `app/shell.js` | In-app only; Settings toggles imply more | Email (Resend) or web push reminders, or relabel the toggles |

## 5. Backend and database summary

See [BACKEND_INTEGRATION_STATUS.md](BACKEND_INTEGRATION_STATUS.md) for the full matrix. Key points:

- 9 API routes: 8 work as coded, and **1 is broken** (`/api/account/delete` → 405).
- 3 migrations. The quota function in 0003 is **unused**.
- **No relational storage for learning data**: one JSON document per user, last write wins, no size limit.
- **No storage buckets.** Avatars are kept as base64 inside the JSON document.
- Production migration state, password policy, SMTP and environment variables were **not verifiable**.

## 6. Security summary

See [SECURITY_AUDIT.md](SECURITY_AUDIT.md):

- **2 Critical:** AI spend has no limit; uncleared copyrighted content is public.
- **3 High:** account deletion broken; repository and private folders served; no security headers.
- **4 Medium and 3 Low.**
- **No secrets were found** in the repository or its history. Row-level security is correctly scoped.

## 7. Mobile summary

See [MOBILE_UX_AUDIT.md](MOBILE_UX_AUDIT.md):

- Emulated only. 0 overflow across 8 marketing widths and 130 workspace screens.
- The tab bar behaves correctly.
- A few small touch targets, such as the "← Past Questions" link at 126×18 px.
- **Heavy first load:** about 5.25 MB on mobile, including a 3.4 MB hero video. First Contentful Paint 4.65 s and load event 11.1 s on emulated Slow 4G (uncompressed local server).

## 8. Performance summary

| Measure | Result | Note |
|---|---|---|
| Landing transfer (mobile) | about 5.25 MB / 49 requests | Video 3.4 MB; scripts 662 KB raw (about 180 KB gzip est.) |
| Slow 4G + 4× CPU | FCP 4.65 s · load 11.1 s | Local uncompressed server |
| 3G + 6× CPU | FCP 8.68 s · load 23.6 s | |
| Workspace open after load | about 0.4 s | Client app is fast once loaded |
| JS + CSS total | 1,085 KB raw → 287 KB gzip | No bundling or code splitting; the whole workspace loads on the landing page |

## 9. EKSU Past Questions special audit

Four different words get used loosely for this content, and they mean different things. This audit keeps them apart:

- **Extracted**: OCR'd and structured.
- **Integrated**: present in the app's data and usable.
- **Verified**: answer key and wording checked internally by Recalro.
- **Cleared**: publication permission documented.

### 9.1 Interactive question bank (CBT)

| Collection | Expected in paper | Extracted | Held back (review queue) | Verified and integrated | Cleared |
|---|---:|---:|---:|---:|---|
| GST 112 · 2010/11 | 50 | 50 | 8 | 42 | **No** (approved for public by product owner; no rights document) |
| GST 112 · 2016/17 | 70 | 34 | 7 | 27 | **No** |
| GST 116 · 2016/17 | 70 | 70 | 17 | 53 | **No** ("pre-clearance, owner accepted risk") |
| GST 118 · 2011/12 | 50 | 50 | 11 | 39 | **No** ("pre-clearance, owner accepted risk") |
| **Total** | **240** | **204** | **43** | **161** | **0 documented** |

- **Coverage.** 3 courses out of about 75 course codes in the private source inventory (146 files, 117 unique).
- **Answer quality.**
  - There are **no official answer keys**. "Verified" means checked by Recalro, not EKSU. The UI says so: "Answers checked and explanations written by Recalro, not EKSU".
  - All 161 published questions carry explanations.
  - The review queue of 43 breaks down as 21 needs review, 11 conflicting key, 9 incomplete and 2 missing answer.
- **Integrity.** Answer keys ship in public JSON and scoring happens in the browser. That is fine for practice, but it cannot support ranked or certified exams.
- **Functional status.** Practice, exam, results, review, mistakes and performance all **passed** runtime tests (see TESTING_REPORT §2.4).
- **Integration gaps.** Past-question attempts (`t:"pastq"`) feed quests and XP. They do **not** feed Weakness Detector or Exam Readiness, and they are not linked to the student's subjects.

### 9.2 PDF paper library

| Measure | Value |
|---|---|
| PDFs published (`past-papers/`, git-tracked) | 91 (58 MB) |
| Course codes | 69 |
| Levels | 100: 10 · 200: 9 · 300: 44 · 400: 25 · unlabelled: 3 |
| Kind | 81 photo scans, 3 exam with worked answers, 2 fragments, 1 typed prep, 1 test, 1 exam with solutions, 1 test with answers, 1 compilation |
| Quality grade | Good 8 · Fair 73 · Poor 9 · **Unreadable 1 (still published)** |
| Excluded | 1 for personal information (verified absent from the published set); 20 exact duplicates |
| Watermarks / third-party marks | Present on several scans; one PDF's metadata title names an outside study group |
| Written practice | Answers stored only in the browser, unmarked |
| Cleared | **No documented permission for any file** |

### 9.3 Verdict

Engineering is in good shape. Publication is not. Until rights are documented, the library and the question bank are **BLOCKED** for a public launch, even though they are functionally the most polished part of the product.

**Recommended path:**

1. Seek permission from the EKSU Directorate of General Studies (or the relevant faculty) and from the original scan owners.
2. Meanwhile, move the PDFs and the question JSON behind sign-in plus an access check, or take them offline.
3. Rewriting git history to remove them is an owner decision because it requires a force-push.

## 10. Functional testing record

See [TESTING_REPORT.md](TESTING_REPORT.md):

- 14 functional flows: 11 PASS, 3 empty-state-only (Quick Practice, Exam Simulator, Weakness).
- HTTP probes: 6 FAIL (delete route, source exposure ×3 groups, private folders, headers).

## 11. Product gap analysis

This section keeps **requirements already in the product** apart from **this audit's own recommendations**.

**A. Already promised by the product** (in the UI, legal text, README or navigation) **and not delivered:**

- Account deletion (privacy policy).
- AI usage limits (privacy policy, README).
- Google sign-in (button).
- Material processing for PDF/DOCX/PPT/images (upload accepts them).
- Quick Practice and Exam Simulator content.
- Study groups with other people and leaderboards (navigation and copy).
- Notification preferences beyond in-app hints (Settings).
- MFA (enabled in config).

**B. The auditor's recommendations** (not existing requirements; for the product owner to decide):

- Connect Past Questions to subjects, readiness and weakness.
- Run Quick Practice and Exam Simulator from the past-question bank.
- Offline-first PWA with a service worker, because of mobile data cost and patchy networks.
- "Sign out and wipe this device" for shared phones and cybercafés.
- Lighter landing page: drop the video on mobile, bundle scripts, load the workspace lazily.
- Server-side event log before any competitive feature.
- Teacher or course-rep content contribution with review workflow and rights capture.
- Reminders by email or WhatsApp (popular in Nigeria) for due reviews.
- Low-data mode.

Details are in [MISSING_FEATURES.md](MISSING_FEATURES.md).

## 12. Issue register (P0–P3)

Complexity: **S** < 1 day · **M** 1–3 days · **L** 1–2 weeks · **XL** > 2 weeks (one experienced developer).
Status of every issue: **Open**.

### P0: launch blockers

**P0-01 · AI usage limits removed (unbounded OpenAI cost)**

| Field | Detail |
|---|---|
| Feature | F40, F35–F39 |
| Severity | Critical |
| Evidence | `server.js` has no `consume_ai_daily_quota` call. `git show 83a0841:server.js` has `consumeAiQuota`. Merge `5862790` removed it. |
| Paths | `server.js`, `supabase/migrations/0003_ai_daily_usage.sql` |
| Solution | Restore `consumeAiQuota` (fail closed, 429 `DAILY_AI_LIMIT`) before each OpenAI call. Confirm 0003 is applied in production. Set an OpenAI project budget cap. Add IP rate limiting. |
| Dependencies | Production Supabase access (P0-04) |
| Complexity | S–M |
| Acceptance | Over-limit returns 429. RPC failure returns 503 with no OpenAI call made. Unit tests cover both. |

**P0-02 · Account deletion broken; privacy policy promises it**

| Field | Detail |
|---|---|
| Feature | F10, F63 |
| Severity | High (legal) |
| Evidence | Local probe: `DELETE /api/account/delete` returns 405. No Settings control. `privacy.html` names "Settings → Account → Delete account". |
| Paths | `server.js`, `api/account/delete.js`, `app.js` (`deleteAccount`), `app/pages-social.js` (Settings) |
| Solution | Restore the route and UI from `83a0841`: recent-auth check, service-role `auth.admin.deleteUser`, local cache cleared. `SUPABASE_SERVICE_ROLE_KEY` set server-side only. |
| Dependencies | P0-04 |
| Complexity | M |
| Acceptance | A test account deletes itself. Its `profiles`, `user_app_state` and usage rows are gone. Sign-in fails. Local cache is cleared. |

**P0-03 · EKSU papers and questions published without documented rights**

| Field | Detail |
|---|---|
| Feature | F48, F50 |
| Severity | Critical (legal and reputational) |
| Evidence | 91 PDFs tracked in git and pushed; `data/pastq/*.json` public; internal report requires permission; approvals record "owner accepted risk" |
| Paths | `past-papers/`, `data/pastq/`, `app/pastq.js` |
| Solution | Owner and legal decision. Obtain written permission, or withdraw public access (auth-gated storage) and consider rewriting history. Strip internal `notes` from public JSON. |
| Dependencies | Owner; EKSU and rights holders |
| Complexity | S (engineering takedown) to L (gated storage); clearance itself is external |
| Acceptance | Each published item maps to a documented permission, **or** none is publicly reachable. |

**P0-04 · Production environment unverified**

| Field | Detail |
|---|---|
| Feature | F02–F05, F13, F40, F67 |
| Severity | High |
| Evidence | No access was used. `config.toml` has SMTP commented out, password minimum 6, email rate 2 per hour. |
| Paths | `supabase/config.toml`, `supabase/migrations/*`, Vercel project settings |
| Solution | Run a written verification checklist (see PRODUCTION_READINESS.md §3): migrations applied, RLS on, custom SMTP live, password policy ≥8, redirect URLs, environment variables present (server-only service key), OpenAI budget. |
| Dependencies | Owner access |
| Complexity | S |
| Acceptance | A signed checklist with screenshots. An end-to-end sign-up, confirm, login and reset passes on staging. |

### P1: must fix for a reliable, safe launch

| ID | Feature | Severity | Description and evidence | Paths | Solution | Deps | Cx | Acceptance |
|---|---|---|---|---|---|---|---|---|
| P1-01 | F64 | High | The whole repository root is served (source, zips, tools, design). In development, `private-content/` and `the-pdf/` (including a scan with student personal data) are served on all interfaces. Probes returned 200. | `server.js` | Allow-list or `public/` directory; bind development to 127.0.0.1; deny-list as defence in depth | none | S | The listed paths return 404 locally and in production |
| P1-02 | F64 | High | No CSP, HSTS, frame-ancestors, Referrer-Policy or Permissions-Policy; supabase-js from CDN without SRI; no rate limiting | `server.js`, (new) `vercel.json` | Add headers; SRI or self-host the SDK; rate-limit `/api/*` | none | S–M | Headers present; CSP blocks inline injection; tested |
| P1-03 | F13 | High | Whole-document last-write-wins sync; no versioning; unbounded size | `app/cloud-sync.js`, migration (new) | Add a `version`/`updated_at` compare-and-swap with a conflict prompt; cap the document size; move avatars to storage; plan a relational split | P0-04 | M–L | Two-context test: no silent loss; conflict surfaced |
| P1-04 | F36 | Medium | 12 MB uploads vs Vercel's ~4.5 MB body limit | `server.js`, `app/tutor.js` | Cap at 3–4 MB in client and server (as in `83a0841`), or upload directly to storage | none | S | A 5 MB file gets a friendly message; a 3 MB file succeeds |
| P1-05 | F56, F63, F06 | Medium | UI contradicts the Terms (groups "Join", generated members); Google button does nothing; honest copy lost in the merge | `app/pages-social.js`, `app/core.js` (achievement), `app.js` | Restore `83a0841` copy; hide or remove the Google button until built | none | S | No screen implies other users or unavailable sign-in |
| P1-06 | F02 | Medium | Server password minimum 6 vs UI 8 | Supabase Auth settings | Raise to ≥8 with letter and number; turn on leaked-password check | P0-04 | S | Auth API rejects weak passwords |
| P1-07 | F04, F67 | High | No custom SMTP; default mailer rate-limited | Supabase Auth SMTP | Configure Resend SMTP plus a branded template; verify SPF/DKIM | Domain DNS | S–M | 20 sign-ups in an hour all receive mail |
| P1-08 | F66 | High | No automated tests or CI | (new) `test/`, `.github/workflows/` | `node:test` unit and API tests; Playwright smoke and viewport sweep in CI | none | M–L | CI green required for merge; covers P0 paths |
| P1-09 | F65 | High | No error tracking, logs or cost monitoring | `server.js`, front end | Structured logs with request ID; error tracker; OpenAI usage alerts | none | S–M | Errors visible within minutes; cost alert fires in a test |
| P1-10 | F01 | Medium | About 5.25 MB mobile first load; 3.4 MB video; 515 KB logo; 22 unbundled scripts | `index.html`, `assets/` | No video on mobile or data-saver; compress the logo to SVG or WebP; defer workspace scripts; cache headers | none | M | Mobile first load < 1.5 MB; FCP < 2.5 s on Slow 4G |
| P1-11 | F30, F31, F52, F54 | Medium | Quick Practice and Exam Simulator are always empty; readiness and weakness ignore past questions (readiness ≤65%) | `app/pages-study.js`, `app/core.js` | Feed past questions into those tools; include `pastq` events in `weakTopics` and `readiness` (map course → subject) | none | M | A student who practises past questions sees non-zero readiness and weak topics |

### P2: important, after launch blockers

| ID | Feature | Description | Paths | Solution | Cx | Acceptance |
|---|---|---|---|---|---|---|
| P2-01 | F22, F23 | Uploads accept PDF/DOCX/PPT/images but discard the content | `app/pages-learn.js` | Storage bucket plus extraction worker; or restrict accepted types to TXT/MD until then | L | An uploaded PDF becomes searchable text |
| P2-02 | F03, F49 | Workspace cache and written answers remain after sign-out; written keys not tied to a user | `app.js`, `app/pastq.js` | Wipe-on-sign-out option; per-user keys | S | After sign-out, nothing from the previous user is readable |
| P2-03 | F57–F62 | Scoring, XP and gems calculated in the browser | `app/core.js`, `app/pastq.js` | Server-side event validation before any competitive feature | L | Edited local state cannot change server totals |
| P2-04 | F07 | Onboarding answers never used | `auth/signup-wizard.js` | Use institution, level and department to pick courses and past questions | M | Course list is filtered by onboarding |
| P2-05 | F56, F58 | Groups mock; leaderboards empty | `app/pages-social.js` | Decide: hide, or build with tables plus RLS plus moderation | S (hide) / XL (build) | No dead or fake social surfaces |
| P2-06 | F49 | Written practice not synced or marked | `app/pastq.js` | Store in state; optional AI marking with rubric and quota | M | Answers follow the user across devices |
| P2-07 | F18 | No reminders | n/a | Email or push for due reviews; relabel toggles meanwhile | M | Opt-in reminder delivered |
| P2-08 | F08 | Avatar as base64 in the synced document | `app/pages-social.js` | Storage bucket with owner RLS | S–M | State document has no image data |
| P2-09 | F50 | Only 161 questions in 3 courses; 43 waiting for review | `data/pastq`, `private-content` | Clear the review queue; expand course by course after rights clearance | L | Published counts match the cleared inventory |
| P2-10 | all | Accessibility not verified; small targets (18–28 px) | CSS | Screen-reader and keyboard audit; 44 px minimum targets | M | WCAG 2.2 AA spot-check passes |
| P2-11 | F14 | MFA enabled in config with no UI | `supabase/config.toml` | Build enrolment or disable | M | Consistent |

### P3: hygiene

| ID | Description | Paths | Solution | Cx |
|---|---|---|---|---|
| P3-01 | Dead code and repository weight: `pastq-data.js`, `composeAnswer`, old dashboard, sample arrays, `styles.css`, 2 zips (7.7 MB + starter), `design/` PNGs | various | Remove from the deployed tree (owner approval) | S |
| P3-02 | Voice instructions contain literal `\\n\\n` | `server.js` | Use real line breaks | S |
| P3-03 | `/__pilot/pastq/index.json` 404 logged on localhost | `app/pastq.js` | Probe only when the pilot server is detected | S |
| P3-04 | README claims quota and deletion features that are absent | `README.md` | Update after P0-01 and P0-02 | S |
| P3-05 | Prototype wording on screen ("in this prototype") | `app/pages-study.js`, `app/pages-learn.js` | Product copy | S |
| P3-06 | Tutor placeholder clipped at 320 px | `app/tutor.js` / CSS | Shorter placeholder or single-line ellipsis | S |
| P3-07 | Internal `notes` in public `paper-library.json`; unused Resend variables | `data/pastq/`, `.env.example` | Strip during export; document or remove | S |
| P3-08 | `requireSupabaseUser` fetch not wrapped in try/catch | `server.js` | Catch the error and return 503 | S |

## 13. Completion assessment

### 13.1 Feature progress (how much of the intended feature set is built)

Each of the 67 features in FEATURE_STATUS.md is weighted by status:

| Status | Weight | Count | Points |
|---|---:|---:|---:|
| COMPLETE | 1.0 | 31 | 31.0 |
| NOT VERIFIED (code complete, unverifiable here) | 0.7 | 8 | 5.6 |
| BLOCKED (built, cannot ship) | 0.8 | 2 | 1.6 |
| PARTIALLY COMPLETE | 0.5 | 11 | 5.5 |
| FRONTEND ONLY | 0.3 | 4 | 1.2 |
| BACKEND ONLY | 0.3 | 1 | 0.3 |
| BROKEN | 0.25 | 2 | 0.5 |
| MOCK/PROTOTYPE | 0.2 | 2 | 0.4 |
| NOT STARTED | 0 | 6 | 0 |
| **Total** | | **67** | **46.1 → about 69%** |

The weights are a judgement call, stated openly so they can be challenged. Counting only COMPLETE features gives **46%** (31/67).

### 13.2 Production readiness (how safe it is to put real students on it)

Ten launch dimensions, each scored 0–10 on the evidence in this audit:

| Dimension | Score | Basis |
|---|---:|---|
| Core functionality (study loop and CBT) | 7 | Runtime-tested and works; some prominent tools are empty |
| Mobile layout | 8 | 0 overflow on 138 emulated screens; not tested on devices |
| Mobile performance | 5 | 11 s load on Slow 4G (uncompressed); a 3.4 MB video |
| Security | 3 | No AI limits, headers or rate limits; source exposed |
| Legal and compliance | 2 | Uncleared content public; deletion promise false |
| Data integrity (sync) | 4 | Last-write-wins whole document |
| Backend verification | 2 | Production state unknown |
| Testing and QA | 1 | No automated tests |
| Observability and operations | 1 | No monitoring or alerts |
| Accessibility | 5 | Good ARIA usage in code; not verified |
| **Average** | **3.8 / 10 → about 38%** | |

Four P0 issues are open, so **Recalro is not production-ready whatever the score says**. A score of 38% does not mean "38% of the way to launch". It means most of the safety, legal and operational foundations are missing, while the visible product is largely built.

### 13.3 Remaining effort (estimate, one experienced full-stack developer)

| Phase | Scope | Estimate |
|---|---|---|
| Phase 0–1: launch blockers | P0-01, P0-02, P0-04, the engineering side of P0-03, P1-01, P1-02, P1-05, P1-06, P1-07 | **1.5–2.5 weeks** (plus external time for rights clearance) |
| Phase 2: reliability | P1-03, P1-04, P1-08, P1-09, P1-10, P1-11, P2-02, P2-08 | **3–4 weeks** |
| Phase 3: product completion | P2-01, P2-04, P2-05, P2-06, P2-07, P2-09, P2-10, P2-11 | **5–8 weeks** |
| **To a safe public beta (Phases 0–2)** | | **about 5–6.5 weeks** |
| **To the full promised scope** | | **about 10–14.5 weeks** |

See [DEVELOPMENT_ROADMAP.md](DEVELOPMENT_ROADMAP.md).
