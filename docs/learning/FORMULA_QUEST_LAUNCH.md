# Formula Quest Beta: launch and operation

**Status:** 248 formulas in 32 paths are released as **Beta**, as the owner decided on 31 December 2026. AI and automated tests checked them. No academic has reviewed any of them, and the app says so.

Access is automatic. There is no account flag, invitation or activation. Formula Quest needs no database migration: progress is saved in the existing `user_app_state` row, and error reports are ordinary support tickets.

## Take a formula down quickly

Edit one file, `data/formulas-off.json`, then commit and push. This also works on the GitHub website.

```json
{ "all": false, "off": ["physics.vault.newton2"] }
```

Or use the command, which checks the id first:

```
npm run formula:off -- physics.vault.newton2 --why "Wrong unit in the worked example"
npm run formula:on  -- physics.vault.newton2
npm run formula:off -- all
```

- It takes effect when Vercel finishes deploying. A page that is already open notices when the student next moves around Formula Quest or returns to the tab. A challenge or exam in progress is not interrupted.
- The formula leaves every path, challenge, exam, search result, saved vault item and flashcard. Students keep their records, and everything returns when it is switched back on.
- A mistyped id or broken file stops the deployment, so check that the deployment succeeded.
- The file is public. Don't write anything private in `why`.
- If the [weekly leaderboard](proposals/LEADERBOARD.md) is on, it keeps its own copy of the questions. `npm run formula:off` prints one line to run in Supabase so that it stops using them too.

## Error reports

"Report an error" is on every formula page, challenge step, exam question and exam result. In a 90 second round it waits for the results. A report names the formula, its version and the exact question. Reports arrive as **bug** tickets titled "Formula error: ..." in the admin dashboard. Each student can send 5 tickets a day. If sending fails, the app offers an email to info@recalro.com.

## Correct a formula

1. Switch it off.
2. Fix the file in `content/library/formulas/`, then run `npm run review -- bump <id> --by "Name" --note "What changed"`. This ends its beta release.
3. Run the checks below, then `npm run review -- beta <id> --by "Owner" --checks structure,worked,questions,marking,demonstration,reading --confirm`.
4. `npm run library:build`, switch it back on, commit and push. Copies in students' vaults and flashcards are corrected too.

## Content checks

| Check | Command |
| --- | --- |
| Structure, units, rearrangements | `npm run library:check` |
| Worked examples and questions | `npm test` |
| Independent check, sharing no code with the app | `node tests/e2e/answers-dump.mjs answers.json && python3 tests/formula-check.py answers.json` |
| Question generation and marking | `node tests/e2e/bulk.mjs`, `node tests/e2e/num.mjs` |
| Every demonstration | `node tests/e2e/demos.mjs 9811` |

## Academic review continues

A beta formula can be verified while it is live. Give the reviewer its review sheet, then:

```
npm run review -- verify  <id> --reviewer "Reviewer name" --checklist accuracy=pass,... --note "..."
npm run review -- approve <id> --by "Owner name"
npm run review -- publish <id> --by "Owner name" --confirm
```

Only then does its page say "Reviewed by an academic". A failed check takes the formula down.

## Release steps

1. `npm run library:build`, then commit the review records **and** `data/library/`. Vercel runs only `node tools/build-public.mjs`. `npm test` fails if the committed files are out of date.
2. Export a clean copy with `git archive`, link `node_modules`, and run `node tools/build-public.mjs` there.
3. Rehearse with `tests/e2e/launch.mjs` on local staging, from that copy.
4. Merge into `main` and push. Vercel deploys to https://recalro.vercel.app.

**To undo:** revert on `main` and push, or use Vercel's instant rollback. Progress is kept.

## Not verified

- Signing in and saving on the **live** database. It needs an account with a confirmed email address. The live table's columns and its refusal of signed-out visitors were confirmed. The ordinary save code is unchanged from production. The new code for two devices saving at once was tested only on local staging. To test it, run `tests/e2e/one-account.mjs` with one test account.
- Real iPhones and Android phones.
