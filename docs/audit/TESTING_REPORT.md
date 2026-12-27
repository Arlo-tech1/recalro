# Recalro: Testing Report

Audit date: 25 December 2026 · Commit `3e50e31`

## 1. Existing automated tests

| Item | Present? | Evidence |
|---|---|---|
| Unit tests | **No** | No test files, no test framework, no `node_modules` |
| Integration / API tests | **No** | |
| End-to-end tests | **No** | Screenshot scripts in `design/` are visual QA helpers, not assertions |
| Linter / formatter / type checking | **No** | |
| CI workflows | **No** | No `.github/workflows` |
| `npm run check` | Yes | `node --check server.js && node --check app.js` → **PASS** |

## 2. Checks run during this audit

All of these were read-only, or ran against a scratch browser profile and a local server with no credentials. The scratch artefacts live in the session scratchpad and are **not** in the repository.

### 2.1 Static checks

| Check | Result |
|---|---|
| `npm run check` | PASS |
| `node --check` on all 33 tracked `.js` files | PASS (0 syntax errors) |
| Secret scan of tracked files and full git history | PASS (no secrets found) |
| Git ancestry: `83a0841` and `5862790` are ancestors of `HEAD` | Confirmed. The regression is in `HEAD`. |

### 2.2 HTTP probes (local `server.js`, no `.env`)

| Request | Expected | Actual | Result |
|---|---|---|---|
| GET `/` | 200 | 200 | PASS |
| GET `/api/config` | 200 with empty values when unconfigured | 200 `{"supabaseUrl":"","supabaseKey":""}` | PASS |
| GET `/api/health` | 200 | 200 `{ok:true, aiConfigured:false, supabaseConfigured:false}` | PASS |
| GET `/api/institutions?q=ab` | 200 | 200 (empty list) | PASS |
| POST `/api/tutor` (no key) | 503, readable message | 503 "AI is not configured yet" | PASS |
| POST `/api/voice-usage` (no Supabase) | 503 | 503 | PASS |
| DELETE `/api/account/delete` | 2xx/401 (route exists) | **405 "Method not allowed."** | **FAIL** |
| GET `/server.js`, `/package.json`, `/README.md`, `/tools/pilot-server.js` | 404 | **200** | **FAIL** (source exposure) |
| GET `/Recalro_Complete_Starter.zip`, `/assets/recalro-phases-1-3-updated.zip` | 404 | **200** | **FAIL** |
| GET `/private-content/eksu/REPORT.md`, `/the-pdf/<file>.pdf` (local only; gitignored) | 404 | **200** | **FAIL** (development server, LAN-reachable) |
| GET `/.env.example`, `/.git/config`, `/supabase/config.toml` | 403/404 | 403 | PASS |
| Path traversal (`..`, encoded) | 403/404 | 403/404 | PASS |
| Security headers on `/` | CSP, HSTS, frame, referrer | only `X-Content-Type-Options` | **FAIL** |

### 2.3 Browser layout tests (headless Chrome 159, emulation)

| Test | Scope | Result |
|---|---|---|
| Marketing page overflow | 8 widths (320–1440) | PASS: 0 overflow at every width |
| Marketing page console and network | 8 widths | PASS: 0 errors, 0 exceptions, 0 failed requests |
| Workspace overflow | 26 routes × 5 widths = 130 screens | PASS: 0 overflow |
| Workspace JS exceptions | 130 screens | PASS: 0 exceptions |
| Workspace console errors | 130 screens | 5 × 404 for `/__pilot/pastq/index.json` (localhost-only pilot probe). Logged as P3. |
| Mobile tab bar present ≤767 / hidden ≥768 | 5 widths | PASS |
| Tutor composer at 320 px | screenshot | Minor: placeholder clipped (P3) |

### 2.4 Functional flows (390 px emulation, empty local workspace, no account)

| # | Flow | Steps | Result | Evidence |
|---|---|---|---|---|
| 1 | Create subject | Subjects → New → fill name, field, 2 modules → submit | **PASS** | Subject saved; route `#/app/subjects/<id>` |
| 2 | Flashcard review (SM-2) | Add 3 cards → Flashcards (all) → Show answer → rate Good | **PASS** | Card state `{ef:2.5, interval:1, reps:1, due:+1 day}`; +10 XP; level 1 at 10%; streak 1 |
| 3 | Persistence after reload | Reload, reopen the app | **PASS** | 1 subject, 3 cards, 1 reviewed card restored from `recalro-app-v2` |
| 4 | Quick Practice | Open | **Empty state only** | "No practice questions available…" (no data source) |
| 5 | Exam Simulator | Open | **Empty state only** | "No exam questions available…" |
| 6 | Weakness Detector | Open | Empty state | "No weak spots detected yet" (even after past-question mistakes; see finding) |
| 7 | Past Questions: start practice | GST 118 → Mixed → 5 → Start | **PASS** | 4 options rendered; active run saved in state |
| 8 | Past Questions: wrong answer | Choose an option → Check | **PASS** | "Not quite", correct option highlighted, explanation and similar-question offer |
| 9 | Past Questions: finish practice | Finish → confirm | **PASS** | Results page; attempt saved |
| 10 | Past Questions: exam mode | Mixed, Exam, 5 questions, 1 min each → Start → answer → flag → next → answer → Submit → confirm | **PASS** | No Check button in exam mode; timer 4:58 → 4:56; dialog "1 Answered, 4 Unanswered, 1 Flagged, 4:55 left"; results with answer review; attempt `{mode:exam, total:5, flags:1}` |
| 11 | My Mistakes | Open `pastq/mistakes` | **PASS** | "Needs revision 2"; last wrong answer and correct answer shown |
| 12 | Tutor while signed out | Type a question → send | **PASS** (graceful) | "Sign in to use Recalro AI." with Retry; chat saved with 2 messages; no crash |
| 13 | Theme | Dark → reload → system (OS dark emulated) → light | **PASS** | Dark kept after reload (`rgb(16,25,27)` background); light restored (`rgb(248,250,250)`) |
| 14 | Console during flows | | **PASS** | 0 exceptions; only the pilot 404 and the expected tutor sign-in error log |

### 2.5 Performance tests

See [MOBILE_UX_AUDIT.md §5](MOBILE_UX_AUDIT.md#5-performance-measured). Summary: about 5.25 MB first load on mobile. First Contentful Paint 4.65 s and load event 11.1 s on emulated Slow 4G with 4× CPU slowdown (uncompressed local server).

## 3. What could not be tested (and why)

| Area | Reason | Status |
|---|---|---|
| Sign-up, email confirmation, login, password reset | No Supabase project credentials locally; the audit rules forbid touching production or real accounts | NOT VERIFIED |
| Cloud sync between two devices | Same | NOT VERIFIED |
| AI tutor answers, attachments, voice, transcription, speech | No OpenAI key; no production calls | NOT VERIFIED |
| Production Supabase (migrations, RLS, SMTP, password policy) | No dashboard or database access used (read-only audit) | NOT VERIFIED |
| Vercel deployment (headers, compression, function limits, environment) | Not inspected | NOT VERIFIED |
| Real iOS Safari and Android Chrome | No devices | NOT TESTED |
| Screen readers, keyboard-only use of the whole app | Out of time scope | NOT TESTED |
| Load and concurrency | Forbidden (no load testing of production) | NOT TESTED |

## 4. Failed tests (summary)

1. `DELETE /api/account/delete` returns 405: account deletion is broken.
2. Repository source, archives and tooling are served as public static files.
3. Private folders (`private-content/`, `the-pdf/`) are served by the development server on all network interfaces.
4. No security headers.
5. Quick Practice and Exam Simulator cannot be used (no questions). This is a product failure rather than a crash.
6. Weakness Detector and Exam Readiness do not reflect past-question practice (code-verified; the runtime showed no weak spots after mistakes).

## 5. Recommended minimum test suite before launch

| Layer | Tests | Tooling suggestion |
|---|---|---|
| Unit | SM-2 `nextState` intervals; `R.readiness`; mastery rules in `pastq.js`; XP and level thresholds; `R.md` escaping (XSS cases) | `node:test` (built in; no new dependencies) |
| API | Each `/api/*`: no auth → 401; bad body → 400; quota exhausted → 429; RPC down → 503; delete route happy path against a **test** Supabase project | `node:test` with a mocked `fetch` |
| End to end | Sign-up → confirm → onboarding → create subject → review → past-question exam → sign out → sign in on a second context → data present; delete account | Playwright against a staging deployment |
| Security | Static deny-list (the paths in §2.2 return 404); security headers present | Same API test file |
| Mobile | The 130-screen overflow sweep from this audit, run on every PR | Playwright viewport matrix |
