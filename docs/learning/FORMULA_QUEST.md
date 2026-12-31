# Formula Quest

A guided path for learning formulas: see one, take it apart, rebuild it, rearrange it, use it, and recall it on later days.

**Status:** 248 formulas in 32 paths (Mathematics 87 formulas, Physics 77, Engineering 51, Chemistry 33), released as **Beta**. A formula used by several subjects is stored once and shares one progress record. AI and automated tests checked them; no academic has reviewed them. See [FORMULA_QUEST_LAUNCH.md](FORMULA_QUEST_LAUNCH.md).

## How it fits the app

| Need | What it uses |
| --- | --- |
| XP, levels, streaks, quests | `R.record` activity: `{t:"learn", kind:"formula"}` answers and `{t:"formula", kind:"session"}` |
| Revision schedule | The flashcard scheduler. A formula and its flashcard share the key `lib-<formula id>.card` |
| Saved formulas | Knowledge Vault items with id `lib-<formula id>`, never duplicated |
| Progress | `state.formulaQuest` in the existing saved state document. No database change |
| Badges, weekly challenge, daily quest | Added to the existing lists, only when formulas are published |

Mastery is **worked out from recorded answers, never stored**. It needs every skill answered twice without hints, at least 80% of the last 10 right, and a correct recall at least 20 hours after the first. Two misses in a row, a missed recall, or a due formula whose estimated recall falls below 80% changes it to "Needs revision".

## Files

- `content/library/formulas/<subject>/*.json`: one file per formula. `content/library/formula-paths.json`: paths and units.
- `tools/library/formulas.mjs`: checks and builds them. `tools/library/formula-sheet.mjs`: the reviewer's sheet.
- `app/formulas.js`: always loaded (mastery rules, schedule, rewards, small sections on other pages).
- Loaded on first use: `formula-math.js` (parsing, equivalence, units), `formula-quiz.js` (questions and marking), `formula-editor.js` (tile keyboard), `formula-sim.js` (demonstrations), `formulas-ui.js` (screens). They must run in this order.

## Adding a formula

1. Copy a similar file in `content/library/formulas/`. Keep `review.state` as `ai-draft`. Never change an id once published: progress and vault items use it.
2. Fill in the variables (with units), `solve` forms, `steps` for each rearrangement, common wrong forms with a reason, problems, and the demonstration.
3. Add the id to a unit in `formula-paths.json`. A new subject needs only a new path with a `subject` and `subjectTitle`.
4. Run `npm run library:check`. It confirms the dimensions balance, every rearranged form and derivative is correct, wrong forms really are wrong, and demonstration goals can be reached.
5. Run `npm run library:preview`, start the server with `RECALRO_LIBRARY_PREVIEW=1`, and try it at `#/app/formulas`.

Questions are generated from the file, so no separate question bank is needed.

## Testing the drafts yourself

`npm run test:formulas`, then open http://localhost:5180/#/app/formulas (or `/phone` for phone sizes). This uses a local test account with no cloud connection, and adds a Test panel that can open every step, skip days and preview celebrations. It lives in `tools/dev/` and is never part of the public site.

## Review and publication

The commands are the same as for lessons (see [ACADEMIC_REVIEW_WORKFLOW.md](ACADEMIC_REVIEW_WORKFLOW.md)): `npm run review -- sheet|submit|verify|approve|publish <formula id>`. The automatic checks prove the algebra. They do not judge wording, scope or suitability for a course: that is the reviewer's job.

The public build fails if a formula that is neither published nor beta appears in the index, a path file or the search index.

## Tools beyond the paths

`app/formula-tools.js` loads on first use and holds the Formula Book, quick practice, formula exams and the progress page. It also supplies:

- **Exam Readiness:** a separate Formulas view, based only on recorded answers.
- **Past Questions:** after a wrong calculation, a link to learn or practise the formula and a way back to the question. No public past-question course has calculations yet, so this has been tested only with a made-up question.

## Saving on several devices

`app/cloud-sync.js` saves the state document. If another device saved first, it fetches that copy, combines the two with `app/state-merge.js` and tries again. Work done offline is kept and joined on the next sign-in. Completed steps have fixed ids, so the same session finished on two devices pays XP once.

## Browser and account tests

Start a drafts server first: `npm run library:preview`, then `RECALRO_LIBRARY_PREVIEW=1 PORT=5178 node server.js`. The tests need Google Chrome.

| Command | Checks |
| --- | --- |
| `node tests/e2e/fq1.mjs`, and `fq3` to `fq7` | Paths, questions, revision, rewards, widths |
| `node tests/e2e/fq2.mjs 9601 390 844 light` | Screens at one size. `t1`, `t2` and `t3` take the same values and cover the book and progress, exams, and links from other pages |
| `node tests/e2e/sweep.mjs 9602 360 dark` | Overflow, contrast, button size and maths on each page |
| `node tests/e2e/perf.mjs 9603` | A slow phone and network, and reduced motion |
| `node tests/e2e/staging.mjs` | Accounts, on local staging (`node tools/dev/staging/start.mjs`, needs PostgreSQL and PostgREST) |

Local staging uses a real database with this project's migrations and access rules. Sign-in is imitated, so it doesn't replace a test on a Supabase test project.

## Launch

See [FORMULA_QUEST_LAUNCH.md](FORMULA_QUEST_LAUNCH.md).

## Not included

- **Ranking by XP.** XP is saved by the student's own browser, so it stays personal. The [weekly leaderboard](proposals/LEADERBOARD.md) uses separate challenges that the database marks.
