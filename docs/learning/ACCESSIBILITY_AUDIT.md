# Accessibility audit (WCAG 2.2 AA), 28 December 2026

Scope: the student app's learning features and the main pages around them, on branch `feature/intelligent-learning-ecosystem`.

Method:
- **Automated:** axe-core 4.10.2 (rules tagged WCAG 2.0/2.1/2.2 A and AA). It ran on 23 routes at 390 px (mobile emulation) and 1366 px, plus 3 pages in dark mode: 49 scans in all.
- **Scripted:** target size (2.5.8), and focus not obscured (2.4.11) by tabbing through pages and checking what is actually drawn at the focused element.
- **Code review** of the visual widgets (keyboard, dragging, motion, live regions) and the new textbook reader.

What was not done:
- **No screen-reader testing** with NVDA, VoiceOver or TalkBack.
- **No testing with disabled users.**

Automated tools find only part of the WCAG failures, so this audit is a floor, not a certificate.

## Results

| | Before fixes | After fixes |
|---|---|---|
| axe violations (failing elements across the 49 scans) | about 510: color-contrast on 41 of 49 scans, aria-tooltip-name on all 49, scrollable-region-focusable on 2 | **3 elements, all on the marketing page, all exempt** (see below) |
| Focused element hidden under a sticky bar (2.4.11) | not measured before | none on the pages tested |
| Targets under 24 px without spacing (2.5.8) | exam topic checkboxes, 20 px, inside 44 px labels | 24 px |

### Fixed

1. **Text contrast (1.4.3).**
   - The secondary text colour `--text-3` was #899395: 3.1:1 on white and 2.9:1 on light grey. It appears in meta lines, crumbs, status pills and many lesson captions. Changed to **#636E71**, which gives 5.2:1 on white and at least 4.5:1 on all light surfaces. The hierarchy is unchanged: it is still clearly lighter than body text (`--text-2`).
   - Orange text `--orange-ink` (#B85500, 4.43:1 on its badge background) changed to **#A84D00** (5.2:1). This affects "AI draft · not yet reviewed" badges and course codes.
   - Marketing and sign-in muted text (#66737A, 4.48:1 on the light footer) changed to #5F6B71 (5.0:1).
   - The active lesson-stage pill was white on #14A09F (3.2:1). It now uses `--teal-600` (5.0:1), as buttons already did.
2. **Focus indicator (1.4.11, 2.4.7).** Every focus ring was teal at 55% transparency (about 1.9:1 against white), which is too faint. Rings are now solid teal: 3.2:1 on white and 5.4:1 on the dark theme.
3. **Focus not obscured (2.4.11).** Added `scroll-padding` so that fields reached with Tab or "jump to section" stop clear of the sticky top bar and, on phones, the bottom tab bar.
4. **Tooltip (4.1.2).** The shared tooltip element had `role="tooltip"` but no text while hidden. It is now hidden from assistive technology until shown, and Escape dismisses it (1.4.13).
5. **Scrollable code and tables (2.1.1).** Code blocks and wide tables scroll sideways but could not be reached by keyboard. Both are now focusable regions with a label.
6. **Target size (2.5.8).** Exam topic checkboxes went from 20 px to 24 px. The whole 44 px row was already clickable.
7. **Textbook reader** (new):
   - On open, focus moves to the chapter title.
   - "In this chapter" moves focus to the chosen section heading.
   - The bookmark button has a label.
   - Reading text is 16.5–17 px with 1.7 line height and at most about 70 characters per line.
   - Smooth scrolling is disabled under reduced motion.
   - The page shows no horizontal scrolling at 390 px.

### Already good (checked)

- **Interactive visuals:**
  - sliders are native range inputs with `aria-valuetext`;
  - readouts are `aria-live="polite"`;
  - graphs and diagrams are `role="img"` with labels, and the guided tasks give a text description;
  - the ordering exercise uses Move up/down buttons, not dragging (2.5.7);
  - animations respect reduced motion, with a static alternative.
- A skip link is present and drawn above the top bar when focused.
- Lesson controls and toolbar buttons are 44 px tall. No page scrolls horizontally at 390 px (all 52 lessons, block by block).

### Remaining exempt or known items

- **Wordmark "ro" in orange** on the landing page (2.8:1): text that is part of a logo or brand name is exempt from 1.4.3.
- **"92%" in the landing page's decorative mock-up ring** (`aria-hidden`, animated): incidental text in a decorative image is exempt. Its colour was also set to light text.
- **Readouts in visuals** announce on every slider step. This is acceptable, but can be chatty with a screen reader. Consider announcing only when a guided task is completed.
- **Not covered by this audit:**
  - the admin and review tooling (command line);
  - PDF documents;
  - the voice tutor;
  - third-party Google sign-in screens.

## How to re-run

The scripts were run from the session scratchpad; they are not part of the repository. To repeat the audit:
1. Install axe-core in a scratch folder (`npm pack axe-core`).
2. Load `axe.min.js` into each page of the running app (`npm start`).
3. Run `axe.run(document, { runOnly: { type: "tag", values: ["wcag2a","wcag2aa","wcag21a","wcag21aa","wcag22aa"] } })`.
4. Check at least 390 px and 1366 px, and dark mode.

## Recommended next steps

1. Test with VoiceOver (iOS Safari) and TalkBack (Android Chrome) on a lesson, a check question, the mastery check, a visual and a textbook chapter.
2. Add the axe scan to CI, to prevent contrast regressions.
3. Review the remaining uses of colour alone. Correct and incorrect answers already pair colour with icons and text; check the charts on the analytics pages.
