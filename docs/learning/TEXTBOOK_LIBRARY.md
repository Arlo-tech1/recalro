# Built-in textbooks: report and how-to

Status (28 December 2026):
- **The reader is built and tested.** One textbook is imported: *forall x: Calgary*, Part I.
- **It is withheld from the live site** until the owner clears it in `content/publication/clearance.json`.
- No permission request has been sent to anyone.

## 1. Outcome by title

| Title | Licence (verified where) | Outcome | Why |
|---|---|---|---|
| *forall x: Calgary* (Magnus, Button, Thomas-Bolduc, Zach; Open Logic Project) | CC BY 4.0: the `LICENSE.md` in the authors' repository at commit `bf49bdb`, plus the project site | **Hosted, Part I only (chapters 1–3), pending owner clearance** | Allows hosting, adaptation, commercial use and AI processing with attribution. The upstream README says the full book also includes material *used with permission* (not CC BY) from *forall x: Lorain County Remix* and *A Modal Logic Primer*. That permission does not pass to Recalro, so only Part I, which comes from the CC BY originals, was imported. |
| OpenStax (7 titles: University Physics 1, Calculus 1, College Algebra 2e, Chemistry 2e, Biology 2e, Introductory Statistics 2e, Economics 3e) | CC BY-NC-SA 4.0 (openstax.org) | **Linked externally only** (chapter links open on openstax.org) | Non-commercial. Recalro is a commercial product, so no copying, hosting, adaptation or AI processing. |
| *OpenIntro Statistics* 4e | CC BY-SA 3.0 (openintro.org/license) | **Linked externally; candidate for hosting** | Hosting is allowed, but (a) converted chapters must stay CC BY-SA, (b) a derivative may not use the "OpenIntro" name in its title, and (c) many figures need checking one by one. Next candidate once forall x is cleared. |
| *Active Calculus* | Conflicting: CC BY-SA 4.0 in the author's colophon; some catalogues list v2.0 as BY-NC-SA | **On hold: licence to confirm** | Confirm the licence printed in the exact edition being imported before any use. If it is NC, link only. |
| NOUN OER courseware | Policy names CC BY-SA for the OER portion only | **Awaiting course-by-course verification** (permission may be needed) | Only part of NOUN's material is OER. Each course pack must show an open licence on the repository before import. Highly relevant to Nigerian curricula. The draft enquiry in `PERMISSION_REQUESTS.md` has not been sent. |
| Siyavula (Grades 10–12 maths and physical sciences) | Unbranded editions CC BY; branded CC BY-ND | **Not imported; unbranded editions are a candidate for prerequisite material** | Branded (ND) editions are rejected: a converted copy is a derivative. Unbranded CC BY files are usable. |
| Wikibooks | CC BY-SA 4.0 + GFDL | **Not imported** | Quality varies; each book would need academic vetting. Some images are fair use and excluded from the licence. |
| Public-domain classics (e.g. Project Gutenberg) | Public domain in the US; status in Nigeria not checked | **Rejected for now** | Copyright terms differ by country. Check each work before use. |

The verification details for each title are in `RESOURCE_SOURCES_AND_LICENSES.md` §3.6. The machine-readable licence record is `content/library/sources.json`; the build rejects a hosted book unless its source is `use: "host"` with publisher-verified permission for hosting, adaptation, commercial use and AI processing.

## 2. What the reader does

Routes:
- `#/app/learn/book/<book>` shows the contents page;
- `#/app/learn/book/<book>/<chapter>[?s=<section>]` opens a chapter, optionally at a section.

Features:
- **Attribution and licence** at the top and bottom of every chapter, with links to the licence and the original. The full statement of changes is on the contents page and at the end of each chapter, as CC BY requires.
- **Contents** with reading time, section count and per-chapter status (Not started, n% read, Read). A **Continue** button returns to the last chapter.
- **Search inside the book**, at section level. Book sections also appear in the main library search under "In the textbooks".
- **Bookmarks** for the section in view, listed on the contents page with deep links.
- **Reading progress:** the furthest point reached in each chapter. A chapter counts as read at 95%, or when the student marks it. Progress is stored in `learn.reading`, which syncs with the account, and the student can resume where they left off.
- **Reading never counts as understanding or mastery.** Each chapter links to its practice lessons and says that mastery comes from answering questions there. This is tested: reading a whole chapter creates no lesson session.
- **Links to lessons both ways.** Topic pages and search results show "Read in the textbook" for chapters linked to that topic.
- **Previous and next chapter.** "Ask the tutor" starts a conversation about the chapter.
- **Accessibility:** the chapter title receives focus on open. The "In this chapter" menu moves focus to the chosen heading. Toolbar controls are labelled. Text in the reader meets 4.5:1 contrast. Smooth scrolling respects reduced motion. There is no horizontal overflow at 390 px.

## 3. How a book is stored and published

```
content/library/books/<id>/book.json        metadata, licence, attribution, changes, source commit + sha256, chapters → topics
content/library/books/<id>/NN-<chapter>.md  converted chapter text (R.md Markdown)
```

`tools/library/build.mjs`:
- validates each book: the source is verified for hosting and the licence matches; every chapter file exists; there is no leftover LaTeX or raw HTML; linked topics exist;
- writes `books/index.json`, `books/<id>/<chapter>.json` and section-level search documents;
- the **preview** build (`--drafts`) includes every valid book;
- the **published** build includes a book only if `clearance.json` → `books.cleared` has an entry with a permission reference, the approver and a date. `lib/publication.js`, `tools/build-public.mjs` (which audits `dist/`) and `server.js` enforce the same rule.

Tests cover this: `tests/library-build.test.js` (three book tests) and `tests/publication.test.js`.

### To clear *forall x: Calgary* for the live site (owner) 🔒

1. Read the three chapters in the local preview (`npm run library:preview`, `npm start`, Learn → Textbooks).
2. Add the entry to `content/publication/clearance.json`:

   ```json
   "books": { "cleared": [ {
     "id": "forallx-calgary",
     "permission": { "from": "Open Logic Project (licence)", "reference": "CC BY 4.0, https://github.com/rzach/forallx-yyc/blob/bf49bdbad28f7567e3d0283078f38bb68e30dc99/LICENSE.md", "date": "2026-12-28" },
     "approvedBy": "<owner name>", "approvedOn": "<YYYY-MM-DD>"
   } ], "withheld": [] }
   ```

3. Run `npm run build:public`, commit `data/library/`, and deploy (approval needed).

### To import another chapter or book

1. Confirm the licence of the exact edition. Record it in `sources.json` with evidence and date, and set `use: "host"` only if hosting, adaptation, commercial use and AI processing are all allowed.
2. Pin the source: commit hash or edition, plus a sha256 of the source file.
3. Convert the text. The forall x converter is `tools/books/convert_forallx.py` (LaTeX to R.md). It handles that project's macros only. Read every converted line against the original.
4. Write `book.json`, including the statement of changes, and link chapters to lessons.
5. Run `npm run library:check`, the preview build and `npm test`, then review it in the reader.
6. Clear it for publication as above.

## 4. Known limitations

- Only text is imported. forall x Part I has no figures; books with figures need each image's licence checked.
- Argument layouts are shown as bullet lists with ∴ before the conclusion, not the book's numbered premises.
- Exercise solutions are not imported. The book's solutions are in a separate part.
- Reading progress uses scroll position, so a student skimming to the end will be marked as having read the chapter. That is acceptable, because reading never counts toward mastery.
