# Recalro: Development Roadmap

Audit date: 25 December 2026 · Based on the issue register in [RECALRO_MASTER_AUDIT.md §12](RECALRO_MASTER_AUDIT.md#12-issue-register-p0p3)

All estimates assume one experienced full-stack developer. Each phase ends with explicit exit criteria. Rights clearance (P0-03) runs in parallel and depends on outside parties.

## Phase 0: Stop the bleeding (2–4 days)

Goal: remove financial, legal and exposure risk from what is already deployed.

| Task | Issue | Effort |
|---|---|---|
| Restore AI quota enforcement from `83a0841`; set an OpenAI budget cap | P0-01 | 0.5–1 d |
| Owner decision on past-paper PDFs and question bank: withdraw public access or document rights; strip internal notes | P0-03 | 0.5 d engineering (+ owner/legal time) |
| Serve from an allow-list; bind development to 127.0.0.1 | P1-01 | 0.5 d |
| Restore the account deletion route and Settings button | P0-02 | 1 d |
| Run the production verification checklist (PRODUCTION_READINESS §3) | P0-04 | 0.5 d |

**Exit criteria:** AI limited and tested; nothing uncleared publicly reachable; deletion works on staging; checklist signed.

## Phase 1: Launch foundations (1–1.5 weeks)

| Task | Issue | Effort |
|---|---|---|
| Security headers, SRI or self-hosted supabase-js, `/api` rate limiting | P1-02 | 1–2 d |
| Restore honest community copy; hide the Google button; hide unprocessed upload types | P1-05, P2-01 (interim) | 0.5 d |
| Raise the password policy; custom SMTP with domain authentication | P1-06, P1-07 | 1 d |
| Upload cap of 3–4 MB in client and server | P1-04 | 0.5 d |
| Align privacy policy, terms and README with the build | P3-04 | 0.5 d |
| Remove prototype wording; delete dead code and zips from the deployed tree (owner approval) | P3-01, P3-05 | 0.5–1 d |

**Exit criteria:** all launch gates G1–G6, G10 and G14 pass. A closed beta is possible.

## Phase 2: Reliability (3–4 weeks)

| Task | Issue | Effort |
|---|---|---|
| Test suite (`node:test` unit and API; Playwright end-to-end and viewport sweep) plus CI | P1-08 | 5–7 d |
| Monitoring: error tracking, structured logs, OpenAI cost alerts | P1-09 | 1–2 d |
| Sync safety: versioned compare-and-swap, conflict prompt, size cap; avatars to storage | P1-03, P2-08 | 4–6 d |
| Mobile performance: drop the video on mobile, compress the logo, defer workspace scripts, cache headers | P1-10 | 2–3 d |
| Past questions feed Quick Practice, Exam Simulator, Weakness and Readiness | P1-11 | 3–4 d |
| Sign-out device wipe; per-user written-practice keys | P2-02 | 0.5–1 d |

**Exit criteria:** gates G7, G8, G9 and G13 pass. Public beta possible.

## Phase 3: Product completion (5–8 weeks)

| Task | Issue | Effort |
|---|---|---|
| Material processing: storage bucket plus PDF/DOCX/PPT extraction plus OCR | P2-01 | 2–3 wk |
| Onboarding-driven personalisation | P2-04 | 3–4 d |
| Written practice sync and marking | P2-06 | 3–5 d |
| Reminders (email first) | P2-07 | 3–5 d |
| Expand the cleared question bank; clear the 43-item review queue | P2-09 | ongoing |
| Accessibility pass; 44 px targets | P2-10 | 3–5 d |
| MFA UI, or disable it | P2-11 | 2–3 d |
| Decide on groups and leaderboards: hide, or build with server-side events (P2-03) | P2-05 | 0.5 d (hide) / 3–4 wk (build) |

**Exit criteria:** every Part A item in [MISSING_FEATURES.md](MISSING_FEATURES.md) is either delivered or removed from the product and copy.

## Phase 4: Growth (optional, after launch)

Offline PWA, low-data mode, WhatsApp reminders, a lecturer and course-rep content portal with rights capture, AI flashcard generation, cohort analytics. These are auditor recommendations (MISSING_FEATURES Part B) and need product-owner approval.

## Top 10 next tasks (in order)

1. Restore AI quota enforcement and set an OpenAI budget cap (P0-01).
2. Decide on and act on public EKSU content: withdraw or document rights (P0-03).
3. Stop serving the repository root; bind development to localhost (P1-01).
4. Restore account deletion (route and UI) (P0-02).
5. Verify production Supabase and Vercel against the checklist (P0-04).
6. Configure custom SMTP and raise the password policy (P1-07, P1-06).
7. Add security headers and rate limiting (P1-02).
8. Restore honest community copy and hide dead surfaces (Google button, groups, empty tools) (P1-05).
9. Add a minimal test suite and CI covering the paths above (P1-08).
10. Make cloud sync conflict-safe (P1-03).
