# Recalro: Executive Summary

Audit date: 25 December 2026 · Commit `3e50e31` · Full detail in [RECALRO_MASTER_AUDIT.md](RECALRO_MASTER_AUDIT.md)

## Bottom line

**Recalro is not yet safe to put in front of real students.** The learning product itself is in good shape: subjects, flashcards with spaced repetition, the planner, and especially the EKSU Past Questions CBT all worked correctly in testing, and the mobile layout was clean on every screen tested. The problems are underneath:

1. **AI spend has no limit.** A December merge removed the daily usage limits, so any account can run up unlimited OpenAI charges.
2. **Account deletion is broken.** The same merge removed it, yet the privacy policy tells students to use it.
3. **Exam papers are published without rights.** 91 EKSU past-paper PDFs and 161 questions are committed to the GitHub repository (whether that repository is public was not checked) and are served by any deployment, without documented publication permission.
4. **The production backend is unverified.** Supabase settings, email delivery and migrations could not be checked.

There are also no automated tests, no error monitoring, and cloud sync that can silently overwrite a student's progress when they use two devices.

## Numbers

| Measure | Value |
|---|---|
| Features audited | 67 |
| Complete (works locally) | 31 |
| Partially complete | 11 |
| Frontend only | 4 |
| Backend only | 1 |
| Mock / prototype | 2 |
| Broken | 2 |
| Not started | 6 |
| Blocked (rights) | 2 |
| Not verified (needs credentials) | 8 |
| Feature progress (weighted) | about 69% |
| Production readiness | about 38% |
| Launch blockers (P0) | 4 |
| Critical security findings | 2 (AI cost, content rights) |
| Remaining effort to a safe public beta | about 5–6.5 developer-weeks (plus rights clearance) |

## What to do next

1. Restore AI limits.
2. Decide what to do about the EKSU content.
3. Stop serving the repository root.
4. Restore account deletion.
5. Verify production.

These five steps take **2–4 days** of engineering and remove the most serious risks. See [DEVELOPMENT_ROADMAP.md](DEVELOPMENT_ROADMAP.md) for the full plan.

## Caveats

- No production systems, real accounts or real phones were used.
- Sign-up, cloud sync and all AI features are marked **not verified**.
- Mobile results come from Chrome device emulation.
- Performance numbers come from an uncompressed local server, so production will be somewhat faster for scripts and styles, though not for the video or images.
