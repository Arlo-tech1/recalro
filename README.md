# Recalro

Recalro is a responsive learning workspace built with semantic HTML, CSS and vanilla JavaScript. Learners can create subjects and study materials, review flashcards, track learning activity, and use the AI Tutor.

## Run locally

1. Install Node.js 20.12 or newer.
2. Copy `.env.example` to `.env` in the project root and configure the required services below.
3. Run `npm install`, then `npm run dev` and open `http://localhost:8000`.

The project has no frontend build step. Opening `index.html` directly does not provide the server APIs required for authentication and AI features.

## Features

- Supabase email/password sign-up, sign-in, password reset, profile storage and learner-state sync.
- Subjects, study materials, flashcards, summaries, quick practice and exam simulation.
- Spaced-repetition reviews, readiness insights, community pages, challenges and rewards.
- AI Tutor, voice and file-analysis APIs served by the included Node.js server.
- Responsive layout, light/dark/system themes and a first-run experience with example course content.

The marketing landing page includes its interactive flashcard preview, product tour, scroll story and feature demos. Activity in those previews is not saved to a learner account.

The workspace includes sample courses, community members, and reward examples. Some analytics and rewards are illustrative and use local learner activity; community membership and leaderboards are not backed by shared server data.

The EKSU onboarding directory and course browser use the supplied workbooks, reviewed 12 December 2026. Course coverage is partial and is not a confirmed current timetable. The import script in `tools/import-eksu-catalogue.py` can rebuild `data/eksu/catalogue.json` and the smaller signup directory from updated workbooks.

Past-paper downloads are branded in the learner's browser using the bundled pdf-lib, keeping the source pages intact. Study guides and reviewed AI transcriptions use a shared print layout. Both include the Recalro brand, campaign footer, and a QR promotion page. Original paper previews remain available. Browser printing may require users to turn off the browser's own headers and footers. The layout does not correct errors already embedded in a scanned or pre-existing paper; AI transcriptions require review against the original. To make a branded copy of a local PDF for review, run `node tools/brand-pdf.js input.pdf output.pdf`.

## Supabase and AI setup

The OpenAI API key is read only by the server. Never add it to browser JavaScript or commit it to source control.

1. Set `OPENAI_API_KEY` and `GEMINI_API_KEY` in `.env`. Google models power text chat, live voice and generated study materials; OpenAI powers read-aloud and recorded-message transcription.
2. Set `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY`. `SUPABASE_ANON_KEY` is also accepted for older projects. Do not use a Supabase secret/service-role key in the browser config.
3. In Supabase, enable email/password sign-up with email confirmations. Add `http://localhost:8000/**` to the Auth redirect URL allowlist for local development; set the production Site URL and add its exact redirect URL before deploying.
4. Apply `supabase/migrations/0001_profiles_and_learning_state.sql`, `0002_usernames.sql`, `0003_ai_daily_usage.sql`, and `20261213001423_gemini_provider_groups.sql` in order. Apply the group migration before configuring additional Gemini keys.
5. Run `npm run dev`.

New sign-ups create a Supabase account. Supabase sends its configured confirmation link to the learner's email; after confirmation, the learner can sign in. The application does not provide a demo or arbitrary-credential sign-in path.

Signed-in learner state is synced to `public.user_app_state`; profile and onboarding data are stored in `public.profiles`. Browser local storage is used as the offline cache. Existing local learner state is not cleared by the launch cleanup.

The AI Tutor and related server endpoints require a valid Supabase access token. Keep both provider keys server-side. Gemini voice uses a short-lived token in the browser. In a subject's Cards tab, generate flashcards or create a study guide, then choose Save as PDF in the print dialog. The app loads `supabase-js` v2 from jsDelivr only when Supabase is configured.

The quota migration sets daily per-account defaults of 50 tutor requests, 10 voice sessions, 20 transcriptions and 60 speech requests, resetting at 00:00 UTC. Account deletion also requires the server-only `SUPABASE_SERVICE_ROLE_KEY`; never expose that key in browser code.

Optional Gemini server-only keys `GEMINI_API_KEY_2` and `GEMINI_API_KEY_3` activate the persistent student groups. New accounts are assigned to the least populated of three slots; existing accounts are backfilled. A missing slot uses `GEMINI_API_KEY`. Never expose keys to the browser. Model overrides: `GEMINI_TUTOR_MODEL` (default `gemma-4-26b-a4b-it`), `GEMINI_TUTOR_MEDIA_MODEL` (default `gemini-3.5-flash-lite`), `GEMINI_STUDY_MODEL`, and `GEMINI_LIVE_MODEL`. OpenAI audio overrides remain `OPENAI_TRANSCRIBE_MODEL` and `OPENAI_TTS_MODEL`. Uploads are limited to 12 MB. DOCX extraction reads the main document body; complex layout, headers, footers and embedded images may not be preserved.

Tutor requests keep the latest conversation turns and at most two older turns relevant to the new question. TXT, Markdown and DOCX uploads send a small set of relevant excerpts; PDFs and images are sent as full attachments. Chat and study generation share the tutor daily quota. Provider failures can still consume a Recalro attempt. A truncated answer is reported instead of automatically sending another request.

## Project structure

- `index.html`, `marketing.css`, `auth.css` — landing page, authentication views and shared styling.
- `app/` — signed-in workspace, local learner state, UI pages, Supabase client and cloud sync.
- `auth/` — sign-up wizard, form components and option data.
- `marketing/` — landing-page navigation, motion, story and feature-demo components.
- `server.js` — static server and authenticated API routes for AI-related features.
- `supabase/migrations/` — profile, learner-state and username tables with row-level security policies.
- `assets/` — local brand assets and favicon.

Run `npm run check` for the project's server and entry-point JavaScript syntax checks.

