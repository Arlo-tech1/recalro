# Recalro: Resource Sources and Licences

Research date: 26 December 2026 · Status: **planning only. No content has been downloaded, copied or imported.**

This is not legal advice. Licence findings are what each publisher's own pages said on the research date. Licences change, so recheck each item at the moment of import and record the date.

## 1. The decision that shapes everything: is Recalro "commercial"?

Most high-quality open textbooks use a **NonCommercial (NC)** licence. Under Creative Commons, commercial use is judged by **the use, not the user**. MIT and LibreTexts both say this explicitly. If Recalro charges students, sells subscriptions, runs ads or is a for-profit venture monetising the service, NC material cannot be used inside the product without separate permission.

The codebase has no payments today. The commercial plan is **not known to the auditor**.

> **Owner decision D1 (required before any import).** Is Recalro, now or within the planning horizon, a commercial service? Until this is answered, this plan treats Recalro as **commercial**: the safe default. NC sources are then limited to **external links**.

## 2. Licence cheat-sheet for Recalro's purposes

| Licence | Host and display inside Recalro | Adapt (lessons, flashcards, questions) | Use commercially | Offer downloads | Obligations |
|---|---|---|---|---|---|
| Public domain (verified) | ✅ | ✅ | ✅ | ✅ | None legally; credit anyway |
| CC BY 4.0 | ✅ | ✅ | ✅ | ✅ | Attribution, licence link, note of changes |
| CC BY-SA 3.0/4.0 | ✅ | ✅ (adaptations must also be BY-SA) | ✅ | ✅ | As CC BY, **plus ShareAlike**: Recalro's adapted lesson must itself be released CC BY-SA |
| CC BY-ND | ✅ (verbatim only) | ❌ | ✅ | ✅ | No adaptations at all |
| CC BY-NC / BY-NC-SA | ✅ **only if non-commercial** | ✅ only if non-commercial (SA keeps the licence) | ❌ | Only if non-commercial | Attribution; NC; SA |
| All rights reserved | ❌ | ❌ | ❌ | ❌ | External link only, or a written licence |
| Publisher-specific AI terms | Check separately | Check separately | Check separately | n/a | See OpenStax below |

**ShareAlike consequence.** A lesson adapted from CC BY-SA material must be published CC BY-SA, and others may then reuse it. That is acceptable, but it must be a conscious choice. Keep such lessons clearly tagged, separate from Recalro-original lessons, which Recalro can license as it chooses.

## 3. Provider findings

Verification status:

- **V-P**: verified on the publisher's own page on 26 Dec 2026.
- **V-S**: verified from consistent secondary sources only.
- **C**: sources conflict.
- **U**: not verified.

### 3.1 OpenStax (Rice University)

| Title | Licence found | Status | Commercial | Notes |
|---|---|---|---|---|
| OpenStax (all textbooks, help centre) | "OpenStax textbooks are published under the Creative Commons Attribution-NonCommercial-ShareAlike (CC BY-NC-SA) license." | V-P | ❌ | Commercial use needs permission through OpenStax's Content Reuse Request Form |
| University Physics Vol. 1 | CC BY-NC-SA 4.0 | V-P | ❌ | Preface: the book "may not be used in the training of large language models" and may not be ingested into LLMs or generative-AI offerings without prior written permission |
| Chemistry 2e | CC BY-NC-SA 4.0 | V-P | ❌ | Same AI restriction |
| Biology 2e | CC BY-NC-SA 4.0 | V-P | ❌ | Same AI restriction |
| Introductory Statistics 2e | CC BY-NC-SA 4.0 | V-P | ❌ | Same AI restriction |
| College Algebra 2e | CC BY-NC-SA 4.0 | V-P | ❌ | Same AI restriction |
| Calculus Vol. 1 | CC BY-NC-SA 4.0 | V-P | ❌ | Same AI restriction |
| Principles of Economics 3e | CC BY-NC-SA 4.0 | V-P | ❌ | Same AI restriction |
| Principles of Accounting Vol. 1 | CC BY-NC-SA 4.0 | V-S | ❌ | |
| Introduction to Python Programming | CC BY 4.0 per its preface (search result) | C | ? | Conflicts with the help-centre statement that all OpenStax books are BY-NC-SA. Recheck before any use. |
| Introduction to Philosophy | CC BY 4.0 in the preface; a chapter page says BY-NC-SA | C | ? | Recheck |
| Writing Guide with Handbook | CC BY 4.0 (secondary) | C | ? | Recheck against the help-centre statement |

**Implications for Recalro.**

- OpenStax is the best-known source for exactly the subjects in scope, but its current terms block (a) commercial use and (b) **putting its text into AI systems** without written permission.
- So OpenStax text must **not** be used to ground the AI Tutor or the search embeddings unless permission is granted.
- Recommended use: **external "Further reading" links** to openstax.org chapters, plus a formal permission request if the owner wants deeper use.
- Many web copies (Lumen, Pressbooks, LibreTexts) carry older CC BY notices. Do not rely on them.

### 3.2 MIT OpenCourseWare

| Item | Licence | Status | Commercial | Notes |
|---|---|---|---|---|
| OCW course materials | CC BY-NC-SA 4.0 | V-S (ocw.mit.edu/terms and MIT support articles) | ❌ | MIT: use is open to all "except for profit-making entities who charge a fee for access to educational materials". Terms restrict AI models trained on OCW to non-commercial use. Some OCW content is third-party material used under US fair use and is not CC-licensed. |

**Use:** external links only (assuming commercial).

### 3.3 The Open University: OpenLearn

| Item | Licence | Status | Commercial | Notes |
|---|---|---|---|---|
| OpenLearn courses | CC BY-NC-SA 4.0 "unless otherwise stated" | V-S (OU copyright page) | ❌ | Third-party items are excluded from the CC licence; individual items vary (some BY-NC-ND) |

**Use:** external links only.

### 3.4 LibreTexts

| Item | Licence | Status | Commercial | Notes |
|---|---|---|---|---|
| LibreTexts library | **Per page**: CC BY, BY-SA, BY-NC-SA, GPL or "undeclared" | V-S | Depends on the page | Every book has a "Detailed Licensing" back-matter page. Mixed licences inside one book are common. "Undeclared" pages must be treated as not reusable. |

**Use:** only page by page, after checking that book's Detailed Licensing page. Prefer going to the original author's edition.

### 3.5 Open Textbook Library (University of Minnesota) and BCcampus

- These are **catalogues**, not licensors. Each book carries its own licence.
- Example checked: BCcampus *Introductory Chemistry, 1st Canadian Edition* is listed CC BY-NC-SA 4.0, with an inconsistent CC BY notice in one hosted copy (status C).
- **Use:** discovery tool only. Verify every title at the source.

### 3.6 Openly licensed titles that allow commercial use (candidates)

| Title | Author / publisher | Subject | Licence | Status | Notes |
|---|---|---|---|---|---|
| *forall x: Calgary* | P. D. Magnus, Tim Button, Robert Trueman, Richard Zach, Aaron Thomas-Bolduc (Open Logic Project) | Philosophy and Logic | CC BY 4.0 | V-S (project site, GitHub, BCcampus agree) | Strong candidate for the logic module; LaTeX source available |
| *OpenIntro Statistics* (4th ed.) | Diez, Çetinkaya-Rundel, Barr (OpenIntro) | Statistics | CC BY-SA 3.0 | V-S (openintro.org/license) | Derivatives may not be printed under the "OpenIntro" title; ShareAlike applies |
| *Active Calculus* | Matt Boelkins et al. | Calculus | CC BY-SA 4.0 (author colophon, LibreTexts) | C | Some catalogues list version 2.0 as BY-NC-SA. Confirm the exact edition's colophon before use. |
| Wikibooks texts | Various | Many | CC BY-SA 4.0 + GFDL | V-S | Quality varies widely; some fair-use images are excluded |
| Siyavula FET Mathematics and Physical Sciences (Grades 10–12) | Siyavula | School maths and physical science (useful as remedial and prerequisite material) | Unbranded editions CC BY; branded editions CC BY-ND 3.0 | V-S | Use **unbranded CC BY** files only |
| NOUN OER courseware | National Open University of Nigeria | Nigerian university courses, including general studies | Policy names CC BY-SA (4.0) for the OER portion | V-S (NOUN OER policy PDF and case studies) | Only *part* of NOUN material is OER. Verify course by course on the OER repository. Very relevant to Nigerian curricula. |
| Public-domain classics (e.g. older texts on Project Gutenberg) | Various | Maths, science history | Public domain (US); check Nigerian status | U | Useful for GST 118 history-of-science context; check the copyright term per work |

### 3.7 Khan Academy (inspiration only)

Khan Academy's materials are CC BY-NC-SA, and its terms restrict use to personal, non-commercial use. Its name and brand are trademarked (V-S). **Do not copy content, structure or UI. Inspiration at the level of teaching ideas only**, as the brief says.

### 3.8 EKSU-specific material

- **Verified from Recalro's own past-paper data:** GST 112 *Use of Library and Study Skills*, GST 116 *Introduction to Entrepreneurial Skills* and GST 118 *History and Philosophy of Science* (100 level, second semester). Topic and concept tags exist for each.
- **Not available:** official course outlines. Topics inferred from past papers show what is *examined*, not the official syllabus. They must be labelled that way until an outline is obtained from EKSU (Directorate of General Studies or departments).
- **Do not invent** other EKSU course codes or outlines. The earlier audit's rights issue (P0-03) applies to all EKSU-sourced material.

## 4. Recommended sourcing model

1. **Recalro Originals (core).** Lessons, worked examples, checks and vault entries **written for Recalro**.
   - They may be drafted with AI from a topic outline and *permitted* references (CC BY / BY-SA / public domain, plus general knowledge). Then a qualified reviewer checks them.
   - Recalro owns these and can license them as it chooses.
   - They must never paraphrase closely from NC or all-rights-reserved books.
2. **Adapted open content.** CC BY and CC BY-SA sections imported with full provenance. BY-SA lessons are flagged and published under BY-SA.
3. **External references.** NC and all-rights-reserved resources (OpenStax, MIT OCW, OpenLearn, Khan Academy, commercial textbooks) appear only as **"Further reading" links** with title, publisher and URL.
4. **Permissions track.** Formal requests to OpenStax (commercial and AI use), NOUN (confirm OER scope) and EKSU (course outlines; past-paper rights).

## 5. Resource record template (every item)

```yaml
id: src-forallx-calgary-2025
title: "forall x: Calgary — An Introduction to Formal Logic"
authors: ["P. D. Magnus", "Tim Button", "Robert Trueman", "Richard Zach", "Aaron Thomas-Bolduc"]
publisher: "Open Logic Project"
source_url: "https://forallx.openlogicproject.org/"
edition: "Fall 2025"            # exact edition checked
subject: "Philosophy and Logic"
level: "University 100"
published: "2025"
license: "CC BY 4.0"
license_url: "https://creativecommons.org/licenses/by/4.0/"
license_evidence_url: "https://forallx.openlogicproject.org/"   # page that states the licence
license_checked_on: "2026-12-26"
permissions: { host: true, display: true, adapt: true, derivatives: true, commercial: true, download: true, ai_grounding: true }
share_alike: false
attribution_text: "Based on forall x: Calgary by P. D. Magnus, Tim Button et al., CC BY 4.0."
third_party_exclusions: "Check images and figures individually"
verification_status: "verified-secondary"   # unverified | verified-secondary | verified-publisher | permission-granted | rejected
reviewer: null
notes: ""
```

The import tool must **refuse** any item whose `verification_status` is not `verified-publisher` or `permission-granted`, or whose permissions do not cover the intended use.

## 6. Acquisition pipeline (reusable)

1. **Discover.** Catalogues (Open Textbook Library, BCcampus, OER Commons, NOUN OER), subject experts.
2. **Licence check.** Open the publisher page, record the licence sentence and URL, take a dated screenshot, check AI-use and third-party exclusions.
3. **Decide the use class.** Original reference, adapt, host verbatim, or link only (per the §2 table and D1).
4. **Import (only adapt/host classes).** Fetch the source file from the publisher, never from mirrors. Store the hash. Convert to structured Markdown/JSON. Keep figure credits.
5. **Map.** Attach to the knowledge graph (subject → module → topic → concept); map to institutional courses.
6. **Author and adapt.** Write lessons, checks and vault entries. Record which source passages informed which lesson.
7. **Academic review.** A qualified reviewer checks accuracy, level and attribution, and sets the state to verified.
8. **Publish.** An owner or editor approves. The build includes only `published` items.
9. **Maintain.** Recheck licences annually and on new editions. Handle errata reports; keep version history.
10. **Takedown.** Documented process with a contact address. Removing an item removes it from search, cache and the AI grounding index.

## Sources consulted (26 December 2026)

- OpenStax licensing help article: https://help.openstax.org/s/article/Licensing-information-of-OpenStax-textbooks
- OpenStax commercial use: https://help.openstax.org/s/article/Commercial-use-under-the-Creative-Commons-License
- OpenStax prefaces:
  - https://openstax.org/books/university-physics-volume-1/pages/preface
  - https://openstax.org/books/chemistry-2e/pages/preface
  - https://openstax.org/books/biology-2e/pages/preface
  - https://openstax.org/books/introductory-statistics-2e/pages/preface
  - https://openstax.org/books/college-algebra-2e/pages/preface
  - https://openstax.org/books/calculus-volume-1/pages/preface
  - https://openstax.org/books/principles-economics-3e/pages/preface
  - https://openstax.org/books/introduction-python-programming/pages/preface
  - https://openstax.org/books/introduction-philosophy/pages/preface
  - https://openstax.org/books/writing-guide/pages/preface
- MIT OCW terms: https://ocw.mit.edu/terms · MIT non-commercial definition: https://support.learn.mit.edu/hc/en-us/articles/42909296669339-How-does-MIT-define-non-commercial-use
- OpenLearn copyright: https://about.open.ac.uk/strategy-and-policies/policies-and-statements/copyright-openlearn
- LibreTexts licensing (example): https://math.libretexts.org/Bookshelves/Calculus/Active_Calculus_(Boelkins_et_al.)/zz%3A_Back_Matter/21%3A_Detailed_Licensing
- OpenIntro licence: https://openintro.org/license
- forall x: Calgary: https://forallx.openlogicproject.org/ · https://github.com/rzach/forallx-yyc/
- Active Calculus colophon: https://faculty.gvsu.edu/boelkinm/Home/APC/html/colophon-1.html
- Wikibooks copyright: https://en.wikibooks.org/wiki/Wikibooks:COPY
- Siyavula open textbooks: https://ng.siyavula.com/read · https://siyavulaeducation.com/work-oer.html
- NOUN OER policy: https://dqa.nou.edu.ng/wp-content/uploads/2024/11/Policy-on-Open-Educational-Resources.pdf
- BCcampus Introductory Chemistry: https://opentextbc.ca/introductorychemistry/
- Khan Academy reuse guidance: https://support.khanacademy.org/hc/en-us/articles/202262954-Can-I-use-Khan-Academy-s-videos-name-materials-links-
