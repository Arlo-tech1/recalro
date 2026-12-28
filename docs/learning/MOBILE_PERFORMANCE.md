# Mobile and performance retest, 28 December 2026

**Real phones were not tested.** All numbers come from headless Chrome on a development Mac:
- 390×844 viewport with touch emulation;
- **4× CPU slowdown**;
- **slow 4G network** (150 ms round trip, 1.6 Mbps down, 750 kbps up);
- served by the local Node server, which does **not** compress responses. Vercel does (gzip or Brotli), so real transfer sizes for text files are about 3–4 times smaller.

Treat these as relative measurements, before and after, not as field data.

## Results

### First visit (empty cache)

| | Before | After this change |
|---|---|---|
| Transferred (uncompressed, local) | 2,064 KB | **1,595 KB** (−23%) |
| First contentful paint | 3.7 s | 3.5 s |
| DOMContentLoaded | 9.1 s | 7.9 s |
| Fully loaded | 11.6 s | 9.4 s |
| Requests | 52 | 52 |

The change: the logo was a 1254×1254 PNG (504 KB) shown at 28–76 px. A 256 px copy (35 KB) is now used everywhere except the voice screen, which shows the logo large. The original file is kept.

The app's text assets (JS, CSS, HTML) total 1.4 MB uncompressed and about **384 KB gzipped**. On Vercel, the first visit should therefore be well under 1 MB in total, though this has not been measured on the live host.

### Inside the app (throttled, after the first load)

| Action | Time to render |
|---|---|
| Library home, first library load | about 2.0 s in the local **preview** (downloads the draft search index, 405 KB). The **published** index is 6 KB today, so it is much faster for students. |
| Search results | under 0.1 s |
| Lesson step with an interactive graph (loads `app/viz.js`, 38 KB, on demand) | about 0.14 s |
| Textbook chapter (one JSON file, 7–18 KB) | under 0.1 s |
| Dashboard | under 0.1 s |
| Long tasks | the longest was 136 ms, during the first load |

### Layout

All 52 lessons were opened block by block at 390 px: **no horizontal overflow**. The textbook contents and chapter pages were also checked. Long "Next lesson" titles now wrap instead of widening the page (fixed in `2c215aa`).

## Recommendations (not done)

1. **Load page code on demand.** Every page's script (past questions, tutor, social, study tools) loads on the first visit. Loading per route, as `viz.js` already does, would cut the first visit by roughly half the JavaScript.
2. **Search index growth.** As lessons are published, `search.json` will approach the preview size (about 400 KB uncompressed for 52 lessons). Split it by subject, or load it on the first search rather than on the library home.
3. **Images.** The landing page's JPEGs (about 120–220 KB each) could be WebP or AVIF at the displayed sizes. `recalro-logo-with name.png` (1.2 MB) is not referenced by the app.
4. **Test on real devices** (`STAGING_TEST_PLAN.md` §G): a mid-range Android phone on mobile data, and an iPhone. Also check that the bottom tab bar never covers a lesson's Next button.
