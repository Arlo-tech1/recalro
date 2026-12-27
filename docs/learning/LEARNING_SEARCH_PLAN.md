# Recalro: Learning Search Plan

Date: 26 December 2026 · Status: **design for approval**

## 1. What exists today

`R.searchKnowledge(query, subject)` in `app/pages-study.js`:

- **Scope:** only the user's own flashcards and vault items.
- **Method:** word overlap, with a +0.5 bonus for the same subject.
- **Gaps:** no stemming, synonyms, course codes or ranking beyond counts.

The command palette (`app/shell.js`, ⌘K) navigates between pages. For a new user, search returns nothing.

## 2. Goals

A student types naturally and gets a **learning plan, not a file list**:

| Query | Expected top result |
|---|---|
| "What is Newton's second law?" | Concept card (definition, $F = ma$) → lesson "Newton's second law" → worked example → practice → vault formula → "Ask the tutor" |
| "how do I solve quadratic equations" | Topic "Quadratic equations" (lesson, worked examples), prerequisite "Factorising" |
| "GST 112 past questions" | Course GST 112 → Past Questions setup (cleared collections only) |
| "youngs modulus" (misspelt, no apostrophe) | Concept "Young's modulus" with its formula, variables and units |
| "teach me integration from the beginning" | Roadmap entry point: the first unmet prerequisite of "Integration" |
| A topic not in the library | "Not in the Recalro library yet" → AI tutor explanation **labelled AI-generated, not reviewed** → "Request this topic" |

## 3. Architecture: hybrid, in two stages

### Stage A: client-side lexical search (ships first; no new infrastructure)

At publish time, `tools/library/build.mjs` produces a **search index**:

| File | Contents | Approximate size (L1) |
|---|---|---|
| `data/library/search/docs.json` | One record per searchable unit: concept, topic, lesson section, worked example, vault entry, course, past-question collection. Each holds `id`, `kind`, `title`, `aliases`, `snippet`, `path`, `subject`, `level`, `courseCodes`. | 150–300 KB raw, ~40–80 KB gzip |
| `data/library/search/terms.json` | Inverted index: term → [docIndex, field, tf] | 200–400 KB raw, ~60–120 KB gzip |
| `data/library/search/lexicon.json` | Synonyms and aliases, course-code patterns, formula symbols | small |

- **Loaded lazily** the first time search opens, then cached by the browser (and the service worker later). Not part of initial page load.
- **Query pipeline:**
  1. Normalise: lowercase, strip accents and apostrophes, British/American spellings.
  2. Detect course codes (`/\b[A-Z]{3}\s?\d{3}\b/` → exact course match first).
  3. Strip intent words ("what is", "how do I", "explain", "teach me") into an **intent** flag: define / how-to / learn-from-start / practise / past-questions.
  4. Stem terms.
  5. Expand synonyms (e.g. "differentiation" ↔ "derivative").
  6. Score with **BM25**, field-weighted: title ×3, aliases ×3, concept definition ×2, body ×1.
  7. Fuzzy-match unknown terms (edit distance ≤1–2 against the lexicon) for typos.
- **Re-rank** by intent:
  - define → concept and vault first
  - how-to → worked examples first
  - learn-from-start → roadmap entry
  - practise → items and past questions first
- Then boost by the student's level, courses (onboarding) and current weak concepts.
- **Group results** into the brief's sections: Recommended lessons, Topic explanations, Worked examples, Formulas and definitions, Practice questions, Past questions, Textbooks and further reading, Related topics, Ask the tutor.
- **Personal content** (the user's own cards, vault and notes) is searched in the same pass from local state and shown in a "From your notes" group. This keeps today's behaviour.

**Why first:** zero server cost; works offline; instant on low-end phones at L1–L2 size (a few thousand documents); no AI needed.

### Stage B: semantic search (optional, when the library grows)

**Trigger:** the library passes about 500 topics, or logs show many zero-result natural-language queries.

- **Embeddings** are computed at publish time for concept definitions, topic summaries and lesson sections. Only **Recalro-original or permission-cleared text** is embedded; OpenStax text must not be, because of its AI-use restriction.
- **Storage:** Supabase `pgvector` table `content_embeddings(id, kind, entity_id, version, embedding)`.
- **`/api/search`:** embeds the query, does a k-NN lookup, then merges with the Stage A lexical results using reciprocal-rank fusion. It is rate-limited and covered by the restored AI quota; results are cached by normalised query.
- **The client falls back to Stage A** if the API fails or the user is offline.

## 4. Search result UI (mobile first)

- **Entry points:**
  - the search icon in the top bar (already present)
  - the ⌘K palette on desktop
  - a "Search any topic" field on Learn home and on the new-user dashboard
- **Full-screen search page** with:
  - the input pinned at the top
  - recent searches
  - suggested searches from onboarding courses
- **Results:**
  - a **top answer card** for define-intent queries (concept definition plus formula plus "Start lesson")
  - then grouped sections, each showing 3 items with "See all"
- **Provenance badge on every result:** Recalro lesson · Adapted (CC BY) · Past question · Further reading (external) · From your notes · AI (not reviewed).
- **No dropdown filters.** Use chips for subject, level and type, plus a bottom sheet for more filters.

## 5. Guardrails

- **Never fabricate.** The "Textbooks" group lists only records in the source registry. External links point to the publisher URL stored at licence-check time.
- **AI fallback** is clearly separated, labelled, and never presented as a library item. It is offered, not automatic, to save cost.
- **Uncleared EKSU content** is never indexed for public search (audit P0-03).
- **Privacy.**
  - Local search over personal notes stays on the device.
  - Stage B sends only the query text to `/api/search`, never personal notes.
  - Query logs are stored without a user ID, for zero-result analysis.

## 6. Quality measurement

- **Golden query set:** about 150 real student queries with the expected top result, run in CI against the built index.
- **Targets:**
  - top-1 correct ≥ 80% for define and course-code queries
  - top-3 correct ≥ 90% overall
  - zero-result rate < 10%
- **Analytics** (privacy-preserving): zero-result queries, which feed the "Request this topic" backlog and the content roadmap.

## 7. Effort

| Work | Estimate |
|---|---|
| Index builder (BM25, lexicon, course codes) in `tools/library/build.mjs` | 3–4 days |
| Client search engine (lazy index load, query pipeline, intent, re-rank) | 4–5 days |
| Search page and palette integration, grouped results, mobile UI | 3–4 days |
| Golden-set tests in CI | 1–2 days |
| Stage B (pgvector, `/api/search`, fusion), when needed | 5–7 days |
