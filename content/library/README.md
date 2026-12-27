# Recalro Library: authoring and review guide

This folder holds Recalro's own lessons as data. The app never reads these files directly: `tools/library/build.mjs` validates them and writes the files the app loads on demand.

| Command | What it does |
|---|---|
| `npm run library:check` | Validate everything, write nothing. Run before every commit. |
| `npm run library:preview` | Build **all** lessons, including unreviewed drafts, into `data/library-preview/`. Local only: this folder is gitignored, and the app only reads it on `localhost`. |
| `npm run library:build` | Build **published** lessons only into `data/library/`. This is what the live site serves. |

To see exactly what students on the live site see while running locally, set `localStorage["recalro-library"] = "published"` in the browser console and reload.

## Folder layout

```
subjects.json                subjects and their modules (ids like physics.mechanics)
sources.json                 every external resource, with its verified licence record
lexicon.json                 search synonyms and common misspellings
topics/<subject>/<slug>.json one file per topic (schema recalro.topic/1)
courses/<id>.json            course maps, e.g. eksu-gst118.json
maps/pastq-concepts.json     links past-question concepts to the topic that teaches them
```

## Review states: the publication gate

Every topic has a `review` block. Only `published` topics reach students.

| State | Meaning | Who sets it |
|---|---|---|
| `ai-draft` | Drafted with AI assistance; nobody has checked it | Author |
| `awaiting-review` | Author has self-checked it and asked for review | Author |
| `verified` | A named subject reviewer has checked accuracy | Reviewer (`reviewedBy` required) |
| `approved` | Reviewer and editor agree it is ready | Editor (`reviewedBy` required) |
| `published` | Live for students | Editor (`reviewedBy` and `reviewedAt` required) |
| `archived` | Withdrawn; never built | Editor |

Rules the build enforces:

- `verified`, `approved` and `published` need a named human in `reviewedBy`. An AI check is never a review.
- `published` also needs `reviewedAt` (ISO date).
- Drafts are excluded from `data/library/` automatically.

**Reviewer checklist:** facts and numbers correct; every MCQ has exactly one defensible answer; distractors are plausible but wrong; explanations say *why*; numeric tolerances are sensible; LaTeX renders; nothing is copied or closely paraphrased from a textbook; difficulty suits the course level; the course outline note is accurate.

## Sources and licences

`sources.json` records every external resource: publisher, edition, licence, the URL where the licence was checked, the date checked, and six permission flags (`host`, `display`, `adapt`, `commercial`, `download`, `aiProcessing`).

- `use: "link-only"`: shown only as external further reading. All non-commercial (NC) resources, including every OpenStax book, must stay link-only.
- `use: "adapt"` or `"host"`: only allowed when `verification` is `verified-publisher` or `permission-granted` **and** commercial use, adaptation and AI processing are all permitted. The build refuses anything else.
- A topic's `sources` field lists material it adapts; `furtherReading` lists link-only material. A link-only source in `sources` is a build error.
- Chapter links (`chapters[]`) must be checked to open (HTTP 200) and carry the exact chapter title.
- Never invent authors, editions or URLs. If something can't be verified, record that (see `authorsNote`).

## Writing a topic

Copy an existing topic (for example `topics/physics/newtons-second-law.json`) and keep its shape.

- **ids** are lowercase, dot-separated and globally unique: topic `physics.newtons-second-law`; concepts `physics.n2.net-force`; items `physics.n2.c1`.
- **Lesson blocks** must include `intro`, `explain`, `check`, `worked`, `practice`, `assess` and `revise` (with an optional `prereq`). Put a `check` after each `explain`, so students answer before moving on.
- `explain` blocks take Markdown in `md`, plus optional `simpler` and `deeper` variants.
- Maths uses LaTeX: `$...$` inline and `$$...$$` on its own line. Escape backslashes in JSON (`"\\frac{a}{b}"`).
- **Items**: `mcq` (2–6 options, `answer` is the option index), `truefalse` (`answer` true/false), `numeric` (`answer`, `tolerance`, optional `unit`) or `text` (`accept[]` of acceptable answers, compared case- and punctuation-insensitively). Each item needs `use` (`check`, `practice` or `assess`), at least one concept, a `prompt` and an `explanation`. Give practice items a `hint` that doesn't give the answer away.
- **Assessment**: the `assess` block's `count` questions are drawn at random from items with `use: "assess"`. Provide at least `count + 2`, so retakes see a fresh set and "similar question" practice can borrow spares.
- **Flashcards** and **vault** entries become the student's own revision material when they save them.
- **Prerequisites**: a topic id that exists, or `{"title": "..."}` for something not yet in the library.

## How progress is judged (so authors know what items are for)

Reading or clicking never counts as understanding. A topic moves through: *viewed* → *completed* (worked through) → *understood* (passed the mastery check at 80% or more, with no hints available) → *retained* (correct, unhinted answers on a later day) → *mastered* (passed the mastery check on two days at least 20 hours apart, with no weak concept). Answers given after using a hint are recorded as assisted and don't count as independent evidence. Quick checks and practice answers feed the per-concept weakness signal.
