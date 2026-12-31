# Academic review workflow

Status: tooling built and tested (`tools/library/review.mjs`, `tests/review.test.js`). **No lesson has been reviewed yet**: all 52 lessons are AI drafts and none is visible on the live site.

## Who does what

| Role | Does | Can't do |
|---|---|---|
| **Author** (staff or AI-assisted drafting) | Writes or corrects a lesson; submits it for review | Verify or publish |
| **Academic reviewer** (subject specialist, named) | Checks the lesson against the checklist; records pass or fail with notes | Publish |
| **Owner** | Approves verified lessons for publication, then publishes | Skip review: the build refuses unreviewed lessons |

## The states a lesson moves through

```
ai-draft ──submit──▶ awaiting-review ──verify (all pass)──▶ academically-verified ──approve──▶ approved-for-publication ──publish --confirm──▶ published
                         │  ▲                                     │                                  │                                    │
                         ▼  │ resubmit                            ▼                                  ▼                                    ▼
                  corrections-required ◀───────────────────────────┴──────────────────────────────────┴────────────────────────────────────┘
any state ──▶ archived
```

- Nothing moves to **published** automatically. Publishing needs:
  - a verification by a **named reviewer** with every checklist item `pass` (or `n/a`);
  - an owner **approval**;
  - an explicit owner `publish … --confirm`.
- Every step is appended to the lesson's `review.history` with who, when, the content version and a **hash of the content**. If anyone edits a verified lesson, the hash no longer matches: the build refuses to publish it and the lesson must be reviewed again.
- `npm run review -- bump <id> --by "Name" --note "…"` records an edit: the version goes up by one, and a verified lesson returns to `awaiting-review`.

### Beta (formulas only)

The owner can release a formula as **beta** before it is reviewed. The record lists who allowed it and which AI and automated checks passed. It never names a reviewer, any edit ends it, and the app labels it as not reviewed by an academic. A beta formula cannot become `published` without the full review above. See [FORMULA_QUEST_LAUNCH.md](FORMULA_QUEST_LAUNCH.md).

## The checklist

| Key | The reviewer confirms |
|---|---|
| `accuracy` | Every statement, definition and fact is correct for the stated level |
| `clarity` | Explanations are clear and use plain language a first-year student can follow |
| `completeness` | The outcomes are covered; nothing essential is missing |
| `maths` | Formulas, units, working and numeric answers are right (`n/a` if none) |
| `workedExamples` | Each step is correct and the reasoning is shown |
| `questions` | Each question has exactly one correct answer, and the marked answer is right |
| `explanations` | Answer explanations are correct and say why wrong options are wrong |
| `attribution` | Adapted material is credited; further reading points to the right chapters |
| `difficulty` | Appropriate for the stated level (e.g. 100-level university) |

For lessons with an interactive visual, reviewers should also check the stated **assumptions** (for example "no air resistance"; "ideal gas") and that the guided tasks give the values the text claims. The automated checks developers run on visuals confirm the widgets work; they are not academic review.

## Step by step

### Reviewer

1. **Get the review sheet:**

   ```
   npm run review -- sheet <topic-id>
   ```

   This writes `content/library/review-sheets/<topic-id>.v<N>.md`, which contains:
   - the whole lesson: concepts, every block, every question with its marked answer and explanation, the flashcards and the vault entries;
   - the checklist table.

   Sheets are gitignored. Print them or annotate them freely.
2. Open the lesson in the local preview (`npm run library:preview`, then `npm start`) to try the interactive parts.
3. **Record the result:**

   ```
   # All good:
   npm run review -- verify <topic-id> --reviewer "Dr A. Name" --checklist accuracy=pass,clarity=pass,completeness=pass,maths=pass,workedExamples=pass,questions=pass,explanations=pass,attribution=pass,difficulty=pass --note "optional"

   # Something needs fixing:
   npm run review -- corrections <topic-id> --reviewer "Dr A. Name" --note "Q7: marked answer should be B; worked example 2 uses g = 10."
   ```

   Any `fail` in `verify` also sends the lesson to `corrections-required`.

### Author

```
npm run review -- list --state corrections-required
# fix the lesson file in content/library/topics/…, then:
npm run review -- bump <topic-id> --by "Name" --note "Fixed Q7 and example 2"
npm run review -- submit <topic-id> --by "Name"
```

### Owner

```
npm run review -- list --state academically-verified
npm run review -- approve <topic-id> --by "Owner name"
npm run review -- publish <topic-id> --by "Owner name" --confirm
npm run build:public        # rebuilds data/library (published only) and audits dist/
```

Commit the changed lesson file and `data/library/`. The lesson becomes visible on the next deployment, and deploying needs approval as usual.

## Formula review packs

`npm run review:pack -- mathematics physics engineering chemistry --out <folder>` makes one printable PDF per subject. A path id, such as `mechanics`, makes a smaller pack. Each formula has its own sheet with a checklist, space for corrections, and the reviewer's name, signature and date. The sheet also prints the content version, a fingerprint of the content and the status on the day of printing.

Record each signed sheet with the `verify` command above. If the content changes afterwards, its fingerprint no longer matches and it must be reviewed again. Automatic and AI checks never count as academic approval.

## Textbooks are separate

Hosted textbook chapters (`content/library/books/`) are not lessons and do not use this workflow. They are published per book through `content/publication/clearance.json` (`books.cleared`), after the owner has checked the licence, attribution and conversion. See `TEXTBOOK_LIBRARY.md`.

## Current queue

`npm run review -- list` → 52 topics, all `ai-draft`:
- mathematics 9, statistics 2 (11);
- physics 11;
- chemistry 8;
- biology 7;
- computer science 9;
- general studies 4;
- logic 1;
- engineering 1.

Suggested first batch, by student demand: GST (scientific method, communication skills, critical thinking), then 100-level maths and physics.
