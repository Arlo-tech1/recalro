# Proposal: fair rankings in study circles

**Status:** proposal. Nothing here is in the app or on the live database. The owner must approve it first.

## Recommendation

Rank only short challenges that the database sets and marks, inside existing study circles, and only for students who opt in. Don't rank today's XP.

## Why today's XP can't be ranked

XP, streaks, mastery and formula progress are saved by the student's own browser into `user_app_state`. That is right for personal progress, but anyone can edit their own copy. A ranking built on it would reward editing, so the app keeps calling these "learning tiers" and says that shared rankings are not enabled.

## What can be ranked

| Idea in the brief | How it would work | Resists farming because |
| --- | --- | --- |
| Weekly XP | Points from ranked challenges this week: 10, plus 5 per right answer, for scores of 4 out of 8 or more | One attempt per subject per day, three a day in total |
| Subject performance | Share of right answers in one subject this week, after at least two attempts | Attempts can't be repeated or dropped after starting on the same day |
| Study consistency | Days this week with a submitted challenge | A day counts once |
| Completed mastery challenges | Challenges this week scoring 7 or 8 out of 8 | Same daily limit |

Ordinary lessons and formula practice stay personal. They keep their own XP.

## What it reuses

- Study circles: membership, invitations, display names and the 30-person limit.
- The circle arena's pattern: questions and marking in a private schema, reached through one checked function.
- Formula Quest and past questions as sources, after academic approval.

## Marking

1. The database picks eight questions, favouring ones the student has met least, and copies them into the attempt.
2. The browser receives the questions without answers or explanations.
3. The student has ten minutes. The database marks the choices and ignores any score the browser sends.
4. Answers and explanations are returned after submission.

## Privacy

- Off by default. A student joins or leaves separately for each circle, and leaving takes effect at once.
- Only display names chosen for that circle are shown. No email, account id, university or answers.
- You see others only if they can see you, and only when at least three people have joined.
- Work done before joining is not shown.
- The list shows the top ten and your own place. It does not name anyone else further down.
- Deleting an account deletes its attempts.

## Migration

[ranked-challenges.sql](ranked-challenges.sql) adds three private tables and one function. It changes no existing table, and the file ends with the commands to undo it. It is kept outside `supabase/migrations` so that no tool applies it by accident.

Tested on local staging, which runs PostgreSQL with this project's own migrations: 25 of 25 checks pass (`tests/e2e/ranked-proposal.mjs`). They cover marking, limits, simultaneous starts, late answers, outsiders, opting in and out, and account deletion. It has not been run on Supabase itself.

## Known limits

- Someone can still look answers up or share them. The daily limit and time limit reduce this but don't stop it.
- A subject needs a good number of approved questions, about 60 or more, or answers will be memorised. There are none yet, because no formula has been approved.
- Weeks and days follow UTC, which is one hour behind Nigeria.
- An unsubmitted attempt uses up that subject for the day but doesn't lower accuracy, so a student could abandon a bad attempt. If that matters, count it as zero.

## Order of work, once approved

1. An academic approves formulas, and the owner publishes them.
2. Apply the migration to a Supabase branch or test project, then rerun the checks there.
3. Build an export that turns approved formulas into bank questions and records who approved each one.
4. Build the screens in the existing circle page.
5. Trial with one circle, then apply to production with separate approval.

## Decisions for the owner

1. Circles only, as recommended, or a public board later as well?
2. Should an abandoned attempt count as zero? Recommended: yes, before launch.
