# Recalro: Mobile and UX Audit

Audit date: 25 December 2026 · Commit `3e50e31`

## What was and was not tested

| Method | Used? | Detail |
|---|---|---|
| Real iPhone / iOS Safari | **No** | Not available. Nothing in this report is an iOS Safari result. |
| Real Android device / Android Chrome | **No** | Not available. |
| Device emulation | **Yes** | Headless Chrome 159 through the DevTools protocol. Mobile widths used device scale factor 3, touch emulation and an Android Chrome user agent. Emulation does not reproduce Safari's viewport and keyboard behaviour, notches, real touch latency or real GPU and memory limits. |
| Code inspection | **Yes** | CSS breakpoints, `SmartMobileNavigation` in `app/shell.js`, tutor composer behaviour. |
| Network and CPU throttling | **Yes** | Emulated "Slow 4G" (150 ms round trip, 1.6 Mbps) with 4× CPU slowdown, and a "3G" profile (300 ms, 750 kbps) with 6× slowdown. |

Server caveat: the local `server.js` sends files **uncompressed and with no cache headers**. Vercel compresses (gzip/brotli), so byte counts and load times below are a **worst case** for the first visit, not a prediction of production.

## 1. Layout: horizontal overflow

**Marketing page.** Widths 320, 360, 375, 390, 430, 768, 1024 and 1440. Overflow was checked at the top and after scrolling the full page.

| Width | Horizontal overflow | Visible interactive elements under 32 px |
|---|---|---|
| 320 | none (0 px) | 18 |
| 360 | none | 18 |
| 375 | none | 18 |
| 390 | none | 18 |
| 430 | none | 18 |
| 768 | none | 19 |
| 1024 | none | 19 |
| 1440 | none | 19 |

The small-target count is mostly navigation menu links measuring about 18 px tall (for example "Dashboard 72×18"). They may belong to a collapsed menu that the probe counted as visible. **Treat this as needing manual confirmation**, not as a proven defect.

**Workspace.** 26 routes × widths 320, 375, 390, 768 and 1440 = **130 screens**.

- Routes: dashboard, subjects, flashcards, review, practice, exam, pastq, pastq course, tutor, summaries, vault, planner, roadmap, analytics, weakness, memory, readiness, reports, groups, challenges, leaderboards, quests, achievements, store, profile, settings.
- **0 screens with horizontal overflow. 0 JavaScript exceptions.**
- The only console error was a 404 for `/__pilot/pastq/index.json` on Past Questions screens. It happens only on localhost, where the app first tries the pilot path. It does no harm, but it is noise.
- Screens were tested with a **new, empty workspace**. Long names, many subjects or long questions were not stress-tested, apart from one subject and three cards in the functional run.

## 2. Mobile navigation

- **Bottom tab bar** (Home, Learn, Practice, AI Tutor, More): `display:grid`, 66 px tall, fixed at the bottom for widths ≤767 px; hidden at ≥768 px, where the sidebar takes over. Verified at all five widths.
- **Hide-on-scroll** (`SmartMobileNavigation`, ≤767 px): reviewed in code only. Not checked with real touch scrolling.
- **Safe-area insets** (iPhone home indicator): `env(safe-area-inset-*)` usage was not verified on a device.

## 3. Touch targets (screens at 390 px)

| Element | Measured | Where | Assessment |
|---|---|---|---|
| Top-bar logo / "Recalro dashboard" link | 28×28 | Every workspace screen | Below the 44×44 (Apple) and 48×48 (Material) guidance. Low impact; it duplicates Home. |
| "← Past Questions" back link | 126×18 | Past Questions course page | Too short to tap reliably; a primary way back. **Fix.** |
| "View all" | 75×20 | Profile | Too short. |
| "Attach an image or document" | 1×1 | Tutor | A visually hidden file input, triggered by the visible + button. **Not a defect.** |

## 4. Specific UI issues found

| ID | Issue | Width | Evidence | Severity |
|---|---|---|---|---|
| M-01 | The tutor composer placeholder "Ask your tutor anything" wraps to two lines and the second line is cut off | 320 px | Screenshot `shot-app-320-tutor.png` (scratch artefact, not committed) | Low |
| M-02 | The 3.4 MB hero video downloads on mobile even though it is marked `preload="none"` / `data-src`. The swap-in script loads it anyway. | all mobile | Network log at 390 px: the media request transferred 3,394 KB | **High** for data cost |
| M-03 | The 515 KB `recalro-logo.png` is used as a small sidebar and header logo. It was the slowest resource under throttling (10.9 s on Slow 4G). | all | Throttled run | Medium |
| M-04 | Pressing Enter in the tutor on phones inserts a new line instead of sending (by design, `app/tutor.js`) | mobile | Code plus run | Information. Matches common chat apps; the send button is clear. |
| M-05 | No PWA manifest or service worker: no home-screen install and no offline shell | all | No `manifest` / `serviceWorker` in the repository | Medium (recommendation) |
| M-06 | Exam mode fills the screen correctly; the palette, flag and submit dialog work at 390 px | 390 | Functional run | Pass |

## 5. Performance (measured)

**Unthrottled local load, 390 px** (marketing page; uncompressed local server):

| Measure | Value |
|---|---|
| Requests | 49 (56 at ≥1024 px) |
| Bytes transferred | about 5.25 MB (about 6.1 MB at ≥1024 px) |
| Breakdown | HTML 32 KB · 13 stylesheets 431 KB · 22 scripts 662 KB · 9 images 674 KB · video 3,394 KB · fonts 60 KB |
| First Contentful Paint | about 224–260 ms (localhost, not representative) |
| DOMContentLoaded / load | 208 ms / 318 ms |

**Throttled, 390 px, first visit, cache disabled:**

| Profile | First Contentful Paint | Largest Contentful Paint | DOMContentLoaded | Load event | Slowest resources |
|---|---|---|---|---|---|
| Slow 4G + 4× CPU | **4.65 s** | 4.65 s | 7.96 s | **11.1 s** | recalro-logo.png 10.9 s; signup-wizard.js, app.js, roadmap-3d.webp, calendar-3d.webp about 7.3–7.5 s |
| 3G + 6× CPU | **8.68 s** | 8.68 s | 16.7 s | **23.6 s** | same order |

Opening the workspace after the page has loaded took about 0.4 s under both profiles. The client-side app itself is quick once its scripts are in.

**Compression estimate.** The JS and CSS that `index.html` loads total 1,085 KB raw and 287 KB with gzip -9. Production compression would cut script and style transfer by about 73%. The video, the PNG logo and the images are already compressed formats and **will not shrink**, so the 3.4 MB video and the 515 KB logo remain the main mobile cost even on Vercel.

Largest scripts (raw → gzip): `pastq.js` 88 → 25 KB · `tutor.js` 74 → 22 KB · `pages-study.js` 58 → 17 KB · `pages-social.js` 50 → 14 KB · `core.js` 45 → 14 KB. All 22 scripts load on the landing page, including the whole workspace, before the visitor has signed up.

## 6. UX observations (product)

1. **Navigation leads to empty screens.** "Quick Practice" and "Exam Simulator" are prominent but can never contain questions. A student taps them and finds nothing. The real practice content (Past Questions) sits elsewhere.
2. **Readiness and weakness insights ignore Past Questions.** A student who only practises past questions sees "No weak spots" and a readiness score that cannot exceed 65%.
3. **The community area implies people who don't exist.** "Join group" and generated member XP contradict the Terms of Service.
4. **Honest empty states.** Most screens explain clearly why they are empty. This is a strength.
5. **Clear feedback in the CBT.** It shows "Not quite. Let's understand why.", the correct answer and the explanation, and offers similar questions.

## 7. Not tested (should be tested before launch)

- Real devices: iPhone (Safari) and low-end Android (Chrome, 2–3 GB RAM) on a real Nigerian mobile network.
- On-screen keyboard behaviour in the tutor and in sign-up forms (iOS viewport resizing).
- Screen readers (VoiceOver, TalkBack). There are 252 `aria-` attributes in the code, and roles are used on the CBT options. Not checked with assistive technology.
- Landscape orientation, browser zoom at 200%, and the operating system's larger-text setting.
- Microphone and voice mode on mobile browsers (needs credentials).
