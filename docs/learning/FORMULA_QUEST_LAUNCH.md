# Formula Quest launch steps

**Waiting for:** academic approval. No formula has it yet, so all 31 paths are blocked. The code is ready. No database migration is needed, because progress is saved in the existing `user_app_state` row.

Access is automatic. There is no account flag, invitation or activation: when a formula is published, every signed-in student gets it, new or existing.

## What to have checked first

| Order | Path | Formulas | Also opens |
| --- | --- | --- | --- |
| 1 | Mechanics | 19 | Weight, friction and moments in Engineering mechanics |
| 2 | Algebra | 9 | Nothing else |
| 3 | Differentiation | 11 | Nothing else |

A launch can start with any one path. Formulas without approval stay hidden even inside a path that is partly open.

## When a signed sheet comes back

Run these for each formula. Use the reviewer's real name and the results they wrote on the sheet. A failed check sends the formula back for correction.

```
npm run review -- submit  <formula id> --by "Owner name"
npm run review -- verify  <formula id> --reviewer "Reviewer name" --checklist accuracy=pass,... --note "..."
npm run review -- approve <formula id> --by "Owner name"
npm run review -- publish <formula id> --by "Owner name" --confirm
```

The full checklist for `verify` is printed by `npm run review -- sheet <formula id>`.

## Launch

1. `npm run library:build`, then commit the review records **and** `data/library/`. Vercel runs only `node tools/build-public.mjs`, so uncommitted library files would leave Formula Quest hidden.
2. `npm test`, then build in a copy: `git archive HEAD | tar -x -C <empty folder>`, link `node_modules`, and run `node tools/build-public.mjs` there. Its last line should show the expected number of published formulas. It refuses to finish if an unpublished one is included.
3. Merge `formula-quest` into `main` and push. Vercel deploys it to https://recalro.vercel.app.
4. On the live site, check that the published paths open at `/#/app/formulas`, the banners show on the dashboard and Learn page, and `/data/library/formulas/<unpublished path>.json` returns 404.

**To undo:** revert the merge on `main` and push, or use Vercel's instant rollback. Student progress is kept.

## Rehearsal

`tests/e2e/launch.mjs` runs the launch on local staging. The test copy treats Mechanics and Algebra as published, without writing any approval. It uses the real sign-up and log-in screens, with email confirmation on, for two new students and one existing student. All 42 checks passed on 31 December 2026.

## Pending production test

Signing in and saving on the live database has not been tested, because it needs a real email confirmation. To run it, create one test account on the live site, put its `EMAIL=` and `PASSWORD=` in a private file outside the project, start the app locally against the live database, and run `tests/e2e/one-account.mjs`. The test stops if the account already has study progress.

Real iPhones and Android phones have not been tested either.
