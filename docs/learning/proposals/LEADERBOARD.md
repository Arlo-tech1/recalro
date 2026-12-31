# Weekly leaderboard

**Status:** live on Recalro's Supabase project since 2026-12-31. The deployed app already includes the leaderboard. The database migration is `20261231083354_recalro_ranked_leaderboard_20261231`; the question bank has 110 active questions each in chemistry, engineering, mathematics and physics.

## How it works

- Students choose to join. The database gives them a made-up name, such as "Bright Heron 42". They can't type one, so there is nothing to moderate.
- A ranked challenge has 8 questions and a 10-minute limit. Each student gets one per subject a day, and three a day in total.
- 4 or more right earns 10 points, plus 5 for each right answer. Fewer than 4 scores nothing.
- The board shows the top 20 and the student's own place, for all subjects or one subject, this week or last week. Weeks start on Monday, Nigerian time.
- It opens when three people have joined.

## Why it doesn't use XP

XP, streaks and formula progress are saved by the student's own browser, so a student could edit them. That is fine for personal progress but not for a ranking. Here the database picks the questions, keeps the answers back, runs the clock and does the marking.

## Deployment record

The schema is tracked in [the applied migration](../../../supabase/migrations/20261231083354_recalro_ranked_leaderboard_20261231.sql). It adds three private tables and three functions. The live database was seeded separately with 440 questions. Answers are not committed to this public repository.

For a **new database**, apply the tracked migrations first, then generate a private question seed outside the repository and run it once in the new project's SQL Editor:

```
node tools/library/leaderboard-bank.mjs --out ../leaderboards-questions.sql
```

Do not run the combined `--with-setup` file on the existing Recalro project: its schema is already installed. In the app, sign in and go to **Community > Leaderboard**.

## Look after it

- **Change the questions:** generate a new private question seed using the command above and run it. It updates questions and retires old ones. Past results are never changed.
- **A formula is wrong:** `npm run formula:off` prints the one line to run so the leaderboard stops asking about it.
- **Turn it off:** `drop function public.recalro_ranked(text,jsonb);` The app goes back to showing only learning tiers. The commands to remove everything are at the end of [leaderboard.sql](leaderboard.sql).

## Privacy

- Only the made-up name, points and number of challenges are shown. No name, email, account id or university.
- A student sees others only after joining. Leaving removes them from the board at once.
- Deleting an account deletes its attempts and its place.

## The questions

They are made from the formulas that are live, and carry the same Beta label. The database can't store one as academically reviewed without a reviewer's name. Each student gets the questions they have met least.

## Checks

| Check | Result |
| --- | --- |
| Database rules: limits, marking, timing, privacy, simultaneous use (`tests/e2e/leaderboard-db.mjs`) | 36 of 36 |
| The app with real sign-in, on phone and desktop, light and dark (`tests/e2e/leaderboard.mjs`) | 49 of 49 |
| Every question worked out again by separate code (`tests/leaderboard-check.py`) | 440 questions, 0 problems |

The challenge tests ran on a local copy of the database, not on production. After activation, production checks confirmed 110 active questions in each subject, row-level security on all three private tables, authenticated access to the RPC, and no anonymous or direct table access. A real signed-in student challenge has not yet been run on production.

## Known limits

- Someone can still look answers up or share them. The limits reduce this but don't stop it.
- One person could open several accounts.
- 110 questions per subject is enough to start. More would make memorising harder.
