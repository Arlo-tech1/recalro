# Recalro: Academic Library Plan

Date: 26 December 2026 · Status: **plan for approval. Nothing has been built or imported.**

Related:

- [RESOURCE_SOURCES_AND_LICENSES.md](RESOURCE_SOURCES_AND_LICENSES.md)
- [GUIDED_LEARNING_ARCHITECTURE.md](GUIDED_LEARNING_ARCHITECTURE.md)
- [LEARNING_SEARCH_PLAN.md](LEARNING_SEARCH_PLAN.md)
- [IMPLEMENTATION_ROADMAP.md](IMPLEMENTATION_ROADMAP.md)
- Earlier audit: [../audit/RECALRO_MASTER_AUDIT.md](../audit/RECALRO_MASTER_AUDIT.md)

## 1. Summary

Today Recalro is a workspace for content the student brings. Almost every learning screen is empty until the student creates subjects, writes flashcards or uploads notes. The only content Recalro supplies is 161 EKSU past questions and 91 past-paper PDFs, and both of those have an open rights problem (audit P0-03).

The proposal: add a **built-in, licence-clean library of Recalro-authored lessons**, organised as a knowledge graph. Connect it to what already works (the SM-2 flashcards, Past Questions CBT engine, mastery rules, vault, tutor, XP and quests) rather than building parallel systems. Uploads stay as an optional extra.

**Four decisions are needed before work starts:**

- **D1. Commercial status.** This decides which sources are usable; see the licences document §1.
- **D2. Academic reviewers.** Who checks lessons, and is their time paid or volunteered?
- **D3. Content format.** Accept the file-based, git-reviewed content model for the first release (recommended), instead of a database CMS.
- **D4. New dependency.** Accept a self-hosted maths renderer (KaTeX, MIT licence) loaded only on lesson pages.

## 2. Current-state audit (§1 of the brief)

### 2.1 Features that need user-provided material

| Feature | Why it is empty or limited for a new user | Evidence |
|---|---|---|
| Dashboard | "Add your first subject" empty state; no recommendations without activity | `app/dashboard-modern.js` (runtime screenshot in audit) |
| Subjects / roadmap / milestones | Only subjects the user creates; the roadmap is built from their own modules | `app/pages-learn.js` |
| Flashcards and SM-2 review | Deck is empty until the user writes cards | `R.cards()` reads `state.customCards` only (`app/core.js`) |
| Summaries and read aloud | Work only on stored text: TXT/MD uploads or vault entries | `app/pages-study.js` |
| Study materials | Upload is the only input; PDF/DOCX/PPT content is discarded | `app/pages-learn.js` |
| Knowledge Vault | Starts empty (sample entries are defined and then cleared: `C.vault = []`) | `app/core.js` |
| Knowledge search (`R.searchKnowledge`) | Searches only the user's own cards and vault | `app/pages-study.js` |
| Tutor "Study with my notes" | Needs an attachment | `app/tutor.js` |
| Quick Practice / Exam Simulator | Empty: no general question bank (not upload-related, but empty for everyone) | `R.content.questions = []` |
| Analytics, Memory, Readiness, Weakness | Need activity; readiness's practice part is always 0 (audit F54) | `app/core.js` |

### 2.2 Existing content

- **161 verified past questions** in 4 papers and 3 courses: GST 112, 116 and 118.
  - Every question has `topic`, `concept`, `difficulty`, `type`, `explanation` and `source` fields.
  - Topic counts: GST 112 has 6 (22–32 concepts per paper), GST 116 has 11 topics and 39 concepts, GST 118 has 9 topics and 26 concepts.
  - These tags are the ready-made bridge between exam questions and lessons.
- **Recalro-written explanations** for all 161 questions. These are Recalro's own text and can be reused, subject to the underlying question-rights issue.
- **91 past-paper PDFs.** Blocked by rights (audit P0-03).
- **No lessons, textbooks, formula sheets or vault content.**

### 2.3 Reusable systems (do not rebuild)

| System | Where | Reuse in the library |
|---|---|---|
| Router and page registry (`R.page`, `#/app/<page>/<sub>?q`) | `app/shell.js` | New `learn`, `topic`, `lesson` and `library` pages |
| Activity log, XP, levels, streaks, quests, achievements (`R.record`) | `app/core.js` | New event types: `lesson`, `check`, `mastery` |
| SM-2 scheduler (`R.rateCard`, `nextState`) | `app/core.js` | Concept flashcards generated from lessons go into the same deck |
| Past Questions CBT engine (setup, run, palette, results, explanations, similar questions) | `app/pastq.js` | Mastery assessments and topic practice; "Learn this concept" link after a wrong answer |
| Mistake mastery rules (independent recall ≥10 minutes later; two different days) | `app/pastq.js` | Generalise into concept mastery |
| Vault model (`title`, `subject`, `category` = formula/law/definition/date, `detail`) | `app/core.js` | Library vault entries extend this shape with variables, units, source |
| Tutor (subject, mode, `?ask=`, `?subject=`, `?topic=`) | `app/tutor.js`, `server.js` | Lesson-context hand-off |
| Markdown renderer `R.md` (escapes HTML; small LaTeX subset: `\frac`, `\sqrt`) | `app/tutor.js` | Lesson body rendering. The subset is too small for calculus and chemistry (see D4). |
| UI kit (empty states, dialogs, bottom sheets, segmented controls, tab bar, themes) | `app/ui.js`, `app/shell.js` | All new screens |
| Onboarding data (institution, faculty, department, level, interests) | `profiles.onboarding` | Personalised recommendations (unused today) |
| Static on-demand JSON loading | `app/pastq.js` loads `/data/pastq/*.json` | The same pattern for `/data/library/*` |

### 2.4 Gaps that affect this project (from the audit)

| Audit issue | Why it matters here |
|---|---|
| P0-01 AI limits removed | The tutor will be used much more from lessons; quotas must be live first |
| P0-03 EKSU content rights | The library must not repeat the problem; past-question links depend on it |
| P1-03 Whole-document last-write-wins sync | Lesson progress adds many events; sync must be safe and bounded |
| P1-08 No tests | Mastery maths and progress need tests from day one |
| Dropdown use | Existing `<select>` controls (tutor learning mode, add-card dialog) conflict with the brief's no-dropdown rule; new screens will use bottom sheets and segmented controls |

## 3. Content structure

Two linked hierarchies:

1. **Global knowledge graph** (institution-independent; this is what search and lessons use):
   `Subject → Module → Topic → Concept`
2. **Institutional catalogue** (maps onto the graph):
   `Institution → Programme → Level → Semester → Course → Course unit → [topic IDs]`

A student searching "calculus" reaches the global graph directly. An EKSU student sees GST 118 as a course whose units point at global topics, for example *Astronomy and the solar system* → `sci.astro.solar-system`.

### 3.1 Entity definitions

| Entity | Key fields |
|---|---|
| Subject | `id`, `title`, `description`, `modules[]` |
| Module | `id`, `subjectId`, `title`, `order`, `topics[]` |
| Topic | `id`, `moduleId`, `title`, `summary`, `prerequisites[]` (topic IDs), `concepts[]`, `estMinutes`, `level` (intro/core/advanced), `lessons[]`, `status` |
| Concept | `id`, `topicId`, `title`, `definition`, `aliases[]`, `formulaIds[]`, `misconceptions[]` |
| Lesson | `id`, `topicId`, `version`, `stages[]` (see the guided-learning architecture), `sources[]`, `authorship` ("Recalro original", "adapted from X") |
| Item (check or practice question) | `id`, `conceptIds[]`, `type` (mcq, true/false, fill-in, match, numeric, short), `prompt`, `answer`, `tolerance`, `hints[]`, `explanation`, `kind` (`lesson-check`, `practice`, `past`) |
| Vault entry | `id`, `conceptId`, `category`, `name`, `explanation`, `formula`, `variables[{symbol, meaning, unit}]`, `example`, `related[]`, `sourceIds[]` |
| Source | Licence record (see RESOURCE_SOURCES_AND_LICENSES §5) |
| Course (institutional) | `id`, `institution`, `code`, `title`, `level`, `semester`, `units[{title, topicIds[]}]`, `outlineSource` (`official` or `inferred-from-past-papers`) |

**Every published entity carries:**

- `reviewState` (draft → awaiting_review → verified → approved → published → archived)
- `version`
- `reviewedBy`
- `reviewedAt`
- `sourceIds[]`

**Past questions keep `kind: "past"` and `authentic: true`.** Supplementary items are `kind: "practice"`, and the UI labels them differently: "Past question · GST 118 2011/12" versus "Practice question by Recalro".

## 4. Initial subject coverage (proposal)

The principle: **depth before breadth.** A small, correct, well-connected library beats a large shallow one. The brief asks for 16 subjects. This plan proposes 3 releases.

| Release | Scope | Rationale | Approximate size |
|---|---|---|---|
| **L1 (pilot)** | **GST 118** (9 topics), **GST 112** (6), **GST 116** (11): Recalro-original lessons aligned to topics evidenced in past papers. Plus a foundations "taster": Algebra fundamentals (3 topics) and Newton's laws (3 topics). | Highest relevance to current users; questions already tagged by topic and concept; tests the full learn → practise → master loop. | About 32 topics, 60–80 lessons, about 400 checks, about 120 vault entries |
| **L2** | General Mathematics and Calculus foundations (functions, limits, differentiation, integration), General Physics mechanics, General Chemistry basics (atoms, bonding, stoichiometry), Logic (adapted from *forall x*, CC BY) | Core 100-level STEM | About 60 topics |
| **L3** | Statistics (OpenIntro, CC BY-SA, as an adaptation source), Biology basics, Economics and Accounting principles, Programming fundamentals, Communication and English skills | Broader 100-level coverage | About 80 topics |

**EKSU outline caveat.** GST topic lists in L1 come from the past questions. They are labelled "Topics based on past examinations" until official outlines are obtained. No other EKSU course codes will be added without a verified source.

## 5. New components required

| Component | Type | Notes |
|---|---|---|
| Learn home (`#/app/learn`) | Page | Recommended subjects, continue learning, popular topics, search entry |
| Subject / roadmap view (`#/app/learn/<subject>`) | Page, extends the existing roadmap visual language | Module path with topic nodes, states and next action |
| Topic page (`#/app/learn/topic/<id>`) | Page | Overview, prerequisites, lessons, practice, past questions, vault items |
| Lesson player (`#/app/learn/lesson/<id>`) | Page | 8-stage guided flow (see the guided-learning architecture) |
| Check item renderers | Components | MCQ (reuse CBT option styles), true/false, fill-in, match, numeric (with tolerance), short answer |
| Global search (`#/app/search`) plus palette integration | Page and component | See the search plan |
| Library vault (browse and save) | Extension of the vault page | "Recalro library" tab next to "My vault" |
| Reader (`#/app/read/<sourceId>/<chapter>`) | Page | Only for host-permitted sources (CC BY / BY-SA / public domain); HTML chapters, not PDF |
| Content build tool | `tools/library/build.mjs` (Node, no dependencies) | Validates schema, licence and review state; writes `data/library/*.json` and the search index |
| Selection sheets | Bottom-sheet components | Replace dropdowns in new flows |

## 6. Backend and database changes (documented only; none applied)

| Change | Needed for | Phase | Notes |
|---|---|---|---|
| None for library content | L1 content is static JSON on the CDN | n/a | Same pattern as `data/pastq` |
| `learning_events` table (append-only: user, type, entity, payload, created_at) and `concept_mastery` (user, concept, state, scores, next_due) with own-row RLS | Progress that is safe across devices and bounded in size | Phase 5 (after audit P1-03) | Removes growth from the single JSON document |
| `content_items`, `content_versions`, `content_sources`, `content_reviews`, roles | Database CMS for non-developer editors | Later (after L2) | File-based in git until then (D3) |
| `pgvector` extension plus `content_embeddings` | Semantic search | Phase 3b, optional | Only Recalro-original and permitted text may be embedded |
| `/api/search` (semantic), `/api/learn/check` (AI marking of short answers) | Semantic search; short-answer feedback | Phase 3b / 4 | Both behind the restored AI quota |

## 7. Cost and resource estimate

These are estimates; prices must be confirmed at purchase time.

| Item | Estimate | Notes |
|---|---|---|
| Hosting (static JSON and lessons) | ≈ $0 extra | Vercel CDN; L1 library ≈ 1–3 MB total, loaded per topic |
| Supabase | Current plan; Pro if needed for pgvector headroom and backups | Check current Supabase pricing |
| AI drafting of lessons | Low (tens of US dollars for L1) | One drafting pass per lesson with a small model; check current OpenAI pricing |
| Embeddings (if semantic search) | Very low at L1/L2 size | Recompute only on publish |
| Runtime AI (tutor from lessons, short-answer marking) | The main variable cost; bounded by quotas | Requires audit P0-01 fixed first |
| **Academic review (human)** | **The main real cost.** About 1–2 reviewer-hours per lesson, so about 80–160 hours for L1 | D2: identify qualified reviewers per subject |
| Engineering | See the roadmap: about 10–14 developer-weeks for L1 end to end | One experienced full-stack developer |

## 8. Risks and dependencies

| Risk | Impact | Mitigation |
|---|---|---|
| Using NC or AI-restricted sources inside a commercial product | Legal | D1; licence gate in the build tool; links only |
| AI-drafted content contains errors | Students learn wrong things | Mandatory human review; nothing publishes without `reviewedBy`; errata button on every lesson |
| No qualified reviewers (D2) | Library cannot grow | Recruit subject reviewers (graduate students, lecturers); pay per lesson |
| EKSU outlines unavailable | Misaligned coverage | Label "based on past exams"; request outlines |
| Past-question rights (audit P0-03) unresolved | Lesson ↔ past-question links unusable publicly | Build links against tags; switch them on only for cleared collections |
| Sync data loss (audit P1-03) | Lost progress damages trust | Fix sync before mastery features ship |
| Scope creep (16 subjects at once) | Shallow, error-prone content | Release plan L1 → L3 |
| Maths rendering on low-end phones | Unreadable formulas | KaTeX loaded only on lesson pages, with a server-rendered fallback for simple cases |
