# Migration 0003 (AI daily quotas): preparation and runbook

Status: **applied in production.** Verified on 28 December 2026 without changing anything: `consume_ai_daily_quota` exists in the live project and refuses anonymous callers, as the migration intends. The live server calls it before every AI request (`consumeGeminiQuota` in `server.js`), after the AI admission check. The steps below remain the procedure for any new environment.

## What the migration does

`supabase/migrations/0003_ai_daily_usage.sql`:

- creates the table `public.recalro_ai_daily_usage (user_id, usage_date, feature, request_count)` with RLS on and **all** direct access revoked from `public`, `anon` and `authenticated`;
- creates the function `public.consume_ai_daily_quota(p_feature text)` (`security definer`, `search_path = ''`). It identifies the caller with `auth.uid()`, increments that user's counter for today (UTC) atomically, and returns `(allowed, remaining, daily_limit)`;
- grants `execute` on that function to `authenticated` only.

| Feature | Daily limit | Server routes that consume it |
|---|---|---|
| `tutor` | 50 | `POST /api/tutor`, `POST /api/teach` (a Teach-me lesson counts as one tutor request) |
| `voice_session` | 10 | `POST /api/voice-session` |
| `transcribe` | 20 | `POST /api/transcribe` |
| `speech` | 60 | `POST /api/speech` |

It is additive: there are no changes to existing tables, no data migration, and no effect on any other feature.

## Why the order matters

The migration file has been in the repository since 27 November 2026, but the code on `main` never calls it. The audit could not confirm whether it was ever applied in production (BACKEND_INTEGRATION_STATUS.md, B3).

This branch restores the quota check in `server.js` (`consumeAiQuota`), and that check **fails closed**:
- If the RPC is missing, slow (over 5 s) or returns anything unexpected, the AI route answers **503** "AI usage limits are not available right now" and does not call OpenAI.
- If a user is over their limit, the route answers **429** with `code: "DAILY_AI_LIMIT"`.

So **if this branch is deployed before the migration is applied, every AI feature stops working** (tutor, Teach-me, voice, transcription and speech). Apply and verify the migration first, then deploy.

## Steps

### A. Check the current state (read-only) 🔒 needs dashboard or SQL access

In the Supabase SQL editor of the **production** project, run read-only queries:

```sql
-- 1. Is the migration already recorded?
select version, name from supabase_migrations.schema_migrations order by version;

-- 2. Does the function exist, and with which signature?
select p.proname, pg_get_function_identity_arguments(p.oid) as args, p.prosecdef as security_definer
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and p.proname = 'consume_ai_daily_quota';

-- 3. Does the table exist, with RLS on?
select relname, relrowsecurity from pg_class where relname = 'recalro_ai_daily_usage';
```

If all three show the objects already exist and match the file, skip to step C.

### B. Apply on staging, then production 🔒

1. **Staging first** (a separate Supabase project, or a branch). Apply the file with the Supabase CLI (`supabase db push` against the staging project ref) or by pasting it into the staging SQL editor.
2. Run the verification in step C against staging, using a throwaway test account (never a real student's account).
3. Point a preview deployment of this branch at staging and use the tutor once. Confirm `/api/tutor` answers 200, not 503.
4. Apply the same file to **production**. It contains `create table if not exists` and `create or replace function`, so re-running it is harmless.

### C. Verify 🔒

Signed in as a **test** user (the RPC needs `auth.uid()`; the service role will not work):

```sql
-- In the SQL editor you can impersonate a test user, or call over REST:
-- POST {SUPABASE_URL}/rest/v1/rpc/consume_ai_daily_quota
--   headers: apikey: <anon key>, Authorization: Bearer <test user's access token>
--   body: {"p_feature": "tutor"}
-- Expected: [{"allowed": true, "remaining": 49, "daily_limit": 50}]
```

Check also:
- `{"p_feature":"unknown"}` must fail with "Unsupported AI feature".
- Calling the RPC without a user token (anon only) must fail with "Authentication required", or a permission error.
- `select * from recalro_ai_daily_usage` run as `authenticated` must be refused, because direct access is revoked.

Then delete the test user's rows if you want a clean table:

```sql
delete from recalro_ai_daily_usage where user_id = '<test user id>';
```

### D. Deploy the code 🔒

Deploy only after step C passes on production. After deploying:
- use the tutor once with a test account (expect 200);
- watch the function logs for `recalro_ai_quota_check_failed`.

## Rollback

- **Code problem:** redeploy the previous production build. The table and function can stay; nothing else uses them.
- **Database:** to remove it completely (only if no deployed code calls it):

```sql
drop function if exists public.consume_ai_daily_quota(text);
drop table if exists public.recalro_ai_daily_usage;
```

## Notes

- Limits reset at 00:00 UTC, which is 01:00 in Nigeria (WAT). The 429 message says "resets at 00:00 UTC".
- Changing a limit later means a new migration that replaces the function. Don't edit 0003 in place once it has been applied.
- The quota protects OpenAI spend. It does not replace the OpenAI account-level usage limit, which should also be set.
