# Weekly leaderboard

**Status:** built and tested on local staging. It is not on the live database yet. The app shows nothing about a leaderboard until the database part is there, so the code is safe to deploy first.

## How it works

- Students choose to join. The database gives them a made-up name, such as "Bright Heron 42". They can't type one, so there is nothing to moderate.
- A ranked challenge has 8 questions and a 10-minute limit. Each student gets one per subject a day, and three a day in total.
- 4 or more right earns 10 points, plus 5 for each right answer. Fewer than 4 scores nothing.
- The board shows the top 20 and the student's own place, for all subjects or one subject, this week or last week. Weeks start on Monday, Nigerian time.
- It opens when three people have joined.

## Why it doesn't use XP

XP, streaks and formula progress are saved by the student's own browser, so a student could edit them. That is fine for personal progress but not for a ranking. Here the database picks the questions, keeps the answers back, runs the clock and does the marking.

## Turn it on

1. Open the project in Supabase, then **SQL Editor**, then **New query**.
2. Paste the whole of `leaderboards-setup.sql` and choose **Run**. It should finish with a table of four subjects, 110 questions each.
3. Open Recalro, sign in and go to **Community > Leaderboard**.

The setup file holds the answers, so it is kept outside this repository. Make it again with:

```
node tools/library/leaderboard-bank.mjs --with-setup --out ../leaderboards-setup.sql
```

It adds three private tables and three functions, and changes no existing table. It runs as one step: if any part fails, nothing is added. Running it a second time shows an error and changes nothing. After it is applied, copy [leaderboard.sql](leaderboard.sql) into `supabase/migrations` so the record matches the database.

## Look after it

- **Change the questions:** make a new file without `--with-setup` and run it. It updates questions and retires old ones. Results are never changed.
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

These ran on a local copy of the database, not on Supabase itself. After turning it on, take one challenge to confirm it.

## Known limits

- Someone can still look answers up or share them. The limits reduce this but don't stop it.
- One person could open several accounts.
- 110 questions per subject is enough to start. More would make memorising harder.
