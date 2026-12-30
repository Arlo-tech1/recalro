# Formula Quest

A guided path for learning formulas: see one, take it apart, rebuild it, rearrange it, use it, and recall it on later days.

**Status:** 28 formulas in 3 paths (Mechanics 12, Differentiation 9, Fluid Mechanics 7). All are `ai-draft`: no academic has reviewed them, so the public build contains none of them and the site shows no Formula Quest entry, badge or quest. On your own machine they appear with a "Preview" notice.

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

The public build fails if an unpublished formula appears in the index, a path file or the search index.

## Not included

- **Shared formula leaderboards.** Learning tiers shows a student's own formula XP by subject. Comparing students needs a server-side table of verified results with row-level security and an opt-in, because XP is currently calculated on the student's device.
- **Integral and derivative tiles** in the formula keyboard. No current formula needs them: derivatives are answered by building the resulting expression.
- **Exam Readiness, Quick Practice and the Exam Simulator** don't use formula answers. Formula work counts in activity, study time and accuracy, but not in a readiness score.
- **Past Questions** links to a formula only when the question's concept is mapped to a published lesson that also has a formula.
