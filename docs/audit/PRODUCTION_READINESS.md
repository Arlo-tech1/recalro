# Recalro: Production Readiness

Audit date: 25 December 2026 · Commit `3e50e31`

## Verdict

**Not ready for real students.**

- The study experience itself is largely built and works well in local testing.
- But four launch blockers are open:
  1. Unlimited AI spend.
  2. Broken account deletion, which the privacy policy promises.
  3. Exam content published without documented rights.
  4. An unverified production backend.
- There are also no tests, no monitoring and no protection against multi-device data loss.

Readiness score: **about 38%** (method in [RECALRO_MASTER_AUDIT.md §13.2](RECALRO_MASTER_AUDIT.md#132-production-readiness-how-safe-it-is-to-put-real-students-on-it)).

## 1. Launch gates

A gate is passed only with evidence: a test result, screenshot or signed checklist.

| # | Gate | Status | Blocking issue(s) |
|---|---|---|---|
| G1 | AI cost is bounded per user and globally | ❌ Fail | P0-01 |
| G2 | Users can delete their account and data | ❌ Fail | P0-02 |
| G3 | All published academic content has documented rights | ❌ Fail | P0-03 |
| G4 | Production Supabase and Vercel are verified against a checklist | ❓ Not verified | P0-04 |
| G5 | Only intended files are publicly served; security headers present | ❌ Fail | P1-01, P1-02 |
| G6 | Sign-up, confirm, login and reset work end to end at expected volume | ❓ Not verified | P0-04, P1-07 |
| G7 | No silent data loss across devices | ❌ Fail (by design) | P1-03 |
| G8 | Automated tests cover P0 paths and run in CI | ❌ Fail | P1-08 |
| G9 | Errors and AI cost are monitored with alerts | ❌ Fail | P1-09 |
| G10 | Legal pages match the product | ❌ Fail | P0-02, P1-05 |
| G11 | Mobile layout has no overflow at 320–430 px | ✅ Pass (emulation) | n/a |
| G12 | Core study loop works (subjects, cards, review, CBT) | ✅ Pass (local) | n/a |
| G13 | Mobile first load is reasonable on 3G/4G | ⚠️ Weak | P1-10 |
| G14 | No feature presents simulated people or data as real | ❌ Fail | P1-05 (groups) |

## 2. Contradictions between legal pages and the build

| Statement | Where | Reality in `3e50e31` |
|---|---|---|
| "To delete your account… use Settings → Account → Delete account" | `privacy.html` | No such control; the API route returns 405 |
| "…enforce AI usage limits" | `privacy.html` | No limits enforced |
| "Shared membership, invitations, peer collaboration, shared leaderboards… are not available" | `terms.html` | Groups UI says "Join group" and shows generated member stats; leaderboards appear in navigation |
| "AI endpoints require the quota migration"; deletion via `SUPABASE_SERVICE_ROLE_KEY` | `README.md` | Neither is used by the code |

## 3. Production verification checklist (P0-04)

Have someone with owner access complete this and keep evidence. **The audit did not perform any of these steps.**

**Supabase**

- [ ] Migrations 0001, 0002 and 0003 applied (check the migration history table).
- [ ] RLS enabled on `profiles`, `user_app_state` and `recalro_ai_daily_usage`; policies match the migrations.
- [ ] Database advisors show no security warnings.
- [ ] Auth password minimum ≥8 with character requirements; leaked-password protection on if available.
- [ ] Email confirmations on; custom SMTP (Resend) configured; sender domain authenticated (SPF, DKIM, DMARC).
- [ ] Email rate limit raised from the default.
- [ ] Site URL `https://recalro.vercel.app` (or the final domain) and redirect URLs correct; localhost removed from production redirects.
- [ ] Backups / point-in-time recovery enabled for the plan.

**Vercel**

- [ ] Environment variables present: `OPENAI_API_KEY`, `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SERVICE_ROLE_KEY`. The service key is server-only and never prefixed for client exposure.
- [ ] Function body-size and timeout limits understood. Realtime voice and large attachments are the risky paths.
- [ ] Response compression active; cache headers for static assets.
- [ ] Deployment protection for preview deployments.

**OpenAI**

- [ ] Project-level monthly budget and alerts.
- [ ] Separate keys for production and development.

**Operations**

- [ ] Error tracking connected; one test error visible.
- [ ] Contact address `info@recalro.com` monitored (it appears in the legal pages).

## 4. Minimum launch scope recommendation

For a **closed beta** with a small, invited EKSU cohort, after the Phase 0–1 work in the roadmap:

- **Ship:** auth, onboarding, subjects, flashcards with SM-2, planner, vault, dashboard and insights, the tutor (quota-limited), and Past Questions **only if** rights are documented or access is limited to the cohort under an agreement.
- **Hide or relabel:** study groups, leaderboards, Quick Practice and Exam Simulator (until they use past questions), the Google button, and the upload types that are not processed.
- **Communicate:** that cloud sync is last-write-wins, until P1-03 is fixed. Advise students to use one device at a time.

A **public launch** should wait for Phase 2 (tests, monitoring, sync safety, performance).

## 5. Operational readiness

| Area | Status |
|---|---|
| Incident response / on-call | None documented |
| Backups and restore drill | Not verified |
| Support channel | Email in legal pages only |
| Content takedown process | None documented (needed for P0-03) |
| Data-processing records (NDPA) | None in the repository |
| Release process | Direct pushes to `main`; no CI, no staging environment documented |
