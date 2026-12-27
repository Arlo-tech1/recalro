# Recalro: Backend and Database Integration Status

Audit date: 25 December 2026 · Commit `3e50e31`

## 1. Architecture as built

```
Browser (vanilla JS single-page app, hash router, global window.R)
  ├─ localStorage "recalro-app-v2"  ← the entire workspace, one JSON object
  ├─ supabase-js v2 (jsDelivr CDN) ── Supabase Auth (email/password)
  │                                 └─ PostgREST: profiles, user_app_state (RLS own-row)
  └─ fetch /api/*  ─────────────────── Node server.js (local) / Vercel functions api/*.js → require('../server')
                                        ├─ /api/config, /api/health
                                        ├─ /api/institutions  → ROR public API (5-min memory cache)
                                        └─ /api/tutor, /api/speech, /api/transcribe,
                                           /api/voice-session, /api/voice-usage → OpenAI
Static JSON: /data/pastq/*.json (question bank), /data/pastq/paper-library.json + /past-papers/*.pdf
```

- **No build step and no dependencies.** `package.json` has scripts only.
- **No `vercel.json`.** Vercel defaults apply: functions from `api/`, static files from the root.
- **All learning data lives in one JSONB document per user.** There are no tables for subjects, cards, attempts, chats or anything else.

## 2. API endpoints

| Route | Auth | Status | Verified locally | Notes |
|---|---|---|---|---|
| GET `/api/config` | none | Working | ✅ 200 `{supabaseUrl:"",supabaseKey:""}` | Returns only a publishable or anon key. |
| GET `/api/health` | none | Working | ✅ `{ok:true, aiConfigured:false, supabaseConfigured:false}` | |
| GET `/api/institutions?q=` | none | Working | ✅ 200 (empty for "ab") | Calls the external ROR API. No rate limit. |
| POST `/api/tutor` | Supabase bearer token | Implemented, **no quota** | ⚠️ 503 "AI is not configured yet" (no key) | Responses API, default model `gpt-4.1-mini`. Attachments up to 12 MB. |
| POST `/api/speech` | Bearer | Implemented, no quota | ❌ blocked (no key) | |
| POST `/api/transcribe` | Bearer | Implemented, no quota | ❌ blocked | |
| POST `/api/voice-session` | Bearer | Implemented, no quota; instruction-string bug | ❌ blocked | WebRTC SDP exchange to `/v1/realtime/calls`. |
| POST `/api/voice-usage` | Bearer | Implemented | ⚠️ 503 "Supabase not configured" | |
| DELETE `/api/account/delete` | Bearer + recent auth (intended) | **BROKEN: route missing** | ❌ 405 | `api/account/delete.js` exists, but `server.js` has no handler (regression from `5862790`). |

## 3. Database objects (from `supabase/migrations`)

| Object | Migration | Purpose | RLS / grants | Used by the app? |
|---|---|---|---|---|
| `profiles` | 0001, 0002 | Name, username, onboarding JSON, avatar settings | select/insert/update own row; anon revoked | ✅ `ensureProfile`/`saveProfile` in `app.js` |
| `user_app_state` | 0001 | Whole workspace JSON (`state jsonb`) | select/insert/update own row | ✅ `app/cloud-sync.js` |
| `username_available(text)` | 0002 | Uniqueness check during sign-up | security definer, granted to anon | ✅ |
| `create_profile_on_signup` trigger | 0002 | Creates the profile row on sign-up | | ✅ (implicit) |
| `recalro_ai_daily_usage` + `consume_ai_daily_quota()` | 0003 | Daily AI limits | RPC | ❌ **Not called by any code** |
| Delete policies | none | | No DELETE policy; deletion is intended to go through the service role plus cascades | n/a |
| Storage buckets | none | | | ❌ Avatars and materials are not stored server-side. |

**Production state not verified.** Whether migrations 0001–0003 are applied in production, which settings the hosted project uses, and which environment variables Vercel holds could not be checked. No dashboard or MCP inspection was performed, to keep the audit strictly read-only.

## 4. Database integration matrix

Legend:

- **Persistence.** *Local* = browser only. *Cloud JSON* = inside the single `user_app_state.state` document. *Table* = its own relational table. *Static* = shipped JSON file.
- **Server authority.** Whether the server validates or computes the data (✅) or trusts the client (❌).

| Feature / data | Persistence | Table | Server authority | Multi-device safe | Size bounded | Status |
|---|---|---|---|---|---|---|
| Account, auth session | Supabase Auth | `auth.users` | ✅ | ✅ | ✅ | Integrated (not verified at runtime) |
| Profile, onboarding answers | Table | `profiles` | ⚠️ RLS only | ✅ | ⚠️ | Integrated |
| Avatar image | Cloud JSON (base64) | none | ❌ | ⚠️ | ❌ | Needs a storage bucket |
| Subjects, modules | Cloud JSON | none | ❌ | ❌ last write wins | ❌ | Needs its own table, or merge logic |
| Flashcards and SM-2 state | Cloud JSON | none | ❌ | ❌ | ❌ | Same as above |
| Study materials (text) | Cloud JSON (≤300 KB each) | none | ❌ | ❌ | ❌ | Needs storage plus a processing service |
| Study materials (PDF/DOCX/PPT/images) | Metadata only | none | n/a | n/a | n/a | **Not integrated** (file contents are discarded) |
| Planner, roadmap, vault | Cloud JSON | none | ❌ | ❌ | ❌ | |
| Activity log (XP, streaks, quests, achievements, gems) | Cloud JSON | none | ❌ | ❌ | ❌ grows without limit | Needs a server-side event log for anything competitive |
| Tutor chats | Cloud JSON | none | ❌ | ❌ | ❌ | Grows without limit |
| AI usage limits | Table | `recalro_ai_daily_usage` | ✅ (designed) | ✅ | ✅ | **Not wired in** (BROKEN) |
| Past-question bank | Static JSON | none | n/a | n/a | ✅ | Public file; answers visible to the client |
| Past-question attempts and mistakes | Cloud JSON (`pastq.attempts`); active run local only | none | ❌ | ❌ | ❌ | |
| Written practice answers | localStorage only | none | ❌ | ❌ not synced | ✅ | Not integrated |
| Study groups, leaderboards | Local only / empty | none | ❌ | n/a | n/a | No backend |
| Notifications | Local only | none | ❌ | n/a | n/a | No backend |
| Institutions | ROR API plus a local list | none | n/a | n/a | n/a | Integrated (lookup only) |

## 5. Synchronisation behaviour (code inspection, `app/cloud-sync.js`)

1. **On sign-in.** `activate()` resets local state if the stored owner differs, then *replaces* local state with the cloud document when one exists.
2. **On every change.** `R.save()` triggers a 700 ms debounced upsert of the **entire** state object.
3. **No conflict handling.** There is no version number, `updated_at` comparison or merge. Data loss is likely in common cases:
   - A student studies on their phone while offline. Meanwhile their laptop syncs a different change. Whichever device saves last overwrites the other.
   - Two open tabs keep overwriting each other.
4. **No size control.** Base64 avatars, up to 300 KB per text material, an unbounded activity log and tutor chats all go into one row on every keystroke-level save. That costs bandwidth for mobile users and will eventually hit request limits.

## 6. What the backend must provide before launch (requirements)

| # | Requirement | Why | Minimum acceptable form |
|---|---|---|---|
| B1 | Restore AI quota enforcement and add rate limiting | Cost and abuse control | `consumeAiQuota` before every AI call (fail closed); IP rate limiting at the edge |
| B2 | Restore the account deletion route | Legal promise; user right | DELETE route, recent-auth check, service-role delete, cascades |
| B3 | Verify the production Supabase setup | Unknown state | Migrations 0001–0003 applied; RLS on; password policy raised; custom SMTP live |
| B4 | Safe sync | Prevent silent loss of student progress | At least: a `version` column with compare-and-swap plus a conflict prompt. Better: split hot data into tables (cards' review state, attempts, chats). |
| B5 | Upload limits that match the platform | Reliability | Client and server cap ≤ 4 MB, or direct-to-storage uploads with signed URLs |
| B6 | File storage | Avatars and materials | Supabase Storage bucket with owner-only RLS |
| B7 | Observability | Find failures | Structured logs with request IDs; error tracking; OpenAI cost dashboard |

Material processing, a real general question bank, groups and leaderboards are product features, not launch blockers. They are listed in [MISSING_FEATURES.md](MISSING_FEATURES.md).
