# EKSU past questions: what is protected, what is still exposed, what to do

> **Update, 2026-12-28: published again by the site owner's decision.** All 91 PDFs and the 4 question collections are back on the live site. No written permission from EKSU is on file, and `content/publication/clearance.json` says so (`pastq.ownerPublished`, `writtenPermission: false`). To take an item down, move its id from `ownerPublished` to `withheld`, run `node tools/pastq/publish.mjs` and `npm run library:build`, and redeploy. The sections below describe the position before this decision.

Status: **safeguards are built on this branch. The remaining exposure is outside this branch and needs owner decisions.** No original has been deleted. Nothing on the live site, GitHub or Vercel has been changed.

## 1. Where things stand

| Item | On `main` (what the live site is built from) | On `feature/intelligent-learning-ecosystem` |
|---|---|---|
| 91 EKSU past-paper PDFs (`past-papers/`) | Tracked in git and served as static files | Not tracked. The originals are kept, unchanged, in `private-content/eksu/` (gitignored, 91 PDFs present on this machine) |
| 4 transcribed question collections (`data/pastq/eksu-*.json`, 161 questions) | Tracked and served | Withheld: listed under `pastq.withheld` in `content/publication/clearance.json` |
| Catalogue files (`data/pastq/index.json`, `paper-library.json`) | List every paper | List only cleared items (currently none) |

**Safeguards on this branch** (all tested by `npm test` and `npm run build:public`):

- `lib/publication.js` decides what is public with an allow-list. Past questions and PDFs need a clearance entry carrying a written permission reference, an approver and a date. The default is deny.
- `tools/build-public.mjs` builds `dist/` (the only folder Vercel serves, per `vercel.json`). It then **audits its own output**: the build fails if any uncleared paper, collection or PDF is present.
- `server.js` applies the same rule when running locally.
- `.vercelignore` stops `private-content/` and the authoring folders from being uploaded at all, as a second layer.

Current build result: `dist/: 96 files … Cleared: 0 past-question collection(s), 0 PDF(s)`.

## 2. Exposure that remains (not fixable from this branch alone)

1. **The live site.** Until this branch is deployed, production keeps serving the 91 PDFs and 161 questions from `main`.
2. **Old Vercel deployments.** Every past deployment keeps its own permanent URL (`<project>-<hash>.vercel.app`), and each serves the files it was built with. Deploying this branch does **not** remove the PDFs from older deployment URLs.
3. **Git history.** The PDFs and collections remain in the history of `main`, and of every clone and fork, on both remotes (`origin`, `legacy`). If either repository is public, anyone can still download them from GitHub, even after a new deployment.
4. **Search engines and archives.** Pages and PDFs may be indexed or cached. `vercel.json` on this branch adds `X-Robots-Tag: noindex` for `/data/`, but that only affects future crawls of the new deployment.
5. **Copies already downloaded** by users cannot be recalled.

## 3. Recommended actions (each needs the owner's approval)

In order of effect:

1. **Deploy this branch to production** after migration 0003 (see `MIGRATION_0003_RUNBOOK.md`; deploying first breaks AI features). This removes the files from the live domain.
2. **Old deployments.** In the Vercel dashboard, delete production deployments that contain `past-papers/`, or turn on Deployment Protection so that old deployment URLs need Vercel login. Deleting deployments is irreversible, but the source stays in git.
3. **Repository visibility.** Check whether `Arlo-tech1/recalro` and `Amigo-1234/recalro` are public. If so, make them private while the history question is decided. This is reversible.
4. **History rewrite (optional, irreversible).** Remove `past-papers/` and `data/pastq/eksu-*.json` from all history with `git filter-repo`, then force-push every branch and tag on both remotes.
   - It changes every commit hash, so all collaborators must re-clone.
   - Open pull requests break.
   - GitHub may keep unreferenced objects for a while; GitHub Support can purge cached views.
   - Take a full backup first. The originals in `private-content/eksu/` are not affected.
5. **Search removal.** If the papers appear in search results, use the search engine's removal tools (e.g. Google Search Console → Removals) for the affected URLs.
6. **Permission.** Send the request drafted in `PERMISSION_REQUESTS.md` §3 to EKSU (sending it needs approval). If permission is granted, add clearance entries and rebuild. Nothing else needs to change.

## 4. Things deliberately not done

- No PDF or transcription was deleted. The originals are preserved in `private-content/eksu/`.
- No change was made to the live site, Vercel settings, GitHub settings or git history.
- No message was sent to EKSU.
