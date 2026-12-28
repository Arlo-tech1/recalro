# Uploads: why the limit is 3 MB, and how to lift it properly

Status: **proposal only.** Nothing here has been built, and no storage bucket, table or setting has been created. Building it needs a Supabase Storage bucket and a migration, so it needs the owner's approval (see "Approvals" at the end).

## 1. How uploads work today

| Where | What is sent | Limit | Where it ends up |
|---|---|---|---|
| AI Tutor attachment (`app/tutor.js:841`) | The whole file, base64-encoded inside the JSON body of `POST /api/tutor` | 3 MiB per file, checked in the browser and again on the server (`server.js` `MAX_UPLOAD_BYTES`) | Forwarded to OpenAI with that single request, then discarded. Not stored. |
| Voice recording (`app/tutor.js:530`) | The audio, base64 in JSON to `/api/transcribe` | 3 MiB | Forwarded to OpenAI for transcription, then discarded. |
| Subject → Materials (`app/pages-learn.js:113`) | Nothing leaves the device | Text files: the first 300 KB of text is kept. Other files (PDF, Word, slides, images): **only the name and size are recorded.** | The learner's state document (localStorage, synced to `user_app_state`) |

The 3 MiB cap exists because of how the file is carried, not because 3 MB is enough:

- A Vercel Function accepts a request body of at most **4.5 MB**.
- Base64 makes a file about **4/3 larger**, so 3 MiB becomes roughly 4.0 MiB, plus the JSON around it. That is about as large as a file can be and still fit in one request.
- Raising `MAX_UPLOAD_BYTES` would simply turn "file too large" messages into Vercel 413 errors.

What this means for students:
- A typical scanned lecture handout or a phone photo of a 20-page past paper is often over 3 MB. Students must compress or split it.
- Materials uploaded to a subject are not really stored: a PDF there is a filename, so "Summarise" only works for plain-text notes.
- An attachment is sent again with every message that uses it, which costs bandwidth on mobile data.

## 2. Proposed design: upload straight to storage, process in the background

```
Browser ──(1) ask for an upload slot──▶ /api/uploads/start        (small JSON: name, size, type)
        ◀─(2) signed upload URL + id──
Browser ──(3) PUT the file directly──▶ Supabase Storage (private bucket "materials")
Browser ──(4) "done"──────────────────▶ /api/uploads/complete     (id only)
                                         └─▶ job row: status = queued
Worker  ──(5) fetch file, extract text, split into chunks, store results; status = ready | failed
Browser ──(6) poll / Realtime──────────▶ status; then use the material by id in Tutor, Teach-me, Summarise
```

1. **Start.** The function checks the user's session, the file type (allow-list: PDF, DOCX, PPTX, TXT/MD, JPEG/PNG/WebP), the declared size (proposed cap 25 MB, per-user total quota e.g. 200 MB) and the daily upload count. It creates a `materials` row (`status = 'uploading'`) and returns a **signed upload URL** for `materials/<user id>/<material id>/<safe name>`. Supabase Storage supports signed upload URLs (`createSignedUploadUrl`); use resumable (TUS) uploads for large files on weak connections.
2. **Upload.** The browser sends the bytes **directly to Storage**. They never pass through a Vercel Function, so the 4.5 MB body limit no longer applies. Show real progress, and allow pause or resume on mobile.
3. **Complete.** The function confirms the object exists, re-checks its real size and type from the stored object (never trust the browser), and marks the row `queued`.
4. **Process.** A background job does the slow work:
   - extract text (PDF text layer; DOCX/PPTX XML; images only if OCR is enabled);
   - split the text into chunks with page numbers;
   - store the chunks for retrieval;
   - set `status = 'ready'`, or `failed` with a reason the student can act on.

   Do this in a queue consumer or scheduled function. Check the function duration limit on the current Vercel plan; a 200-page PDF should not be extracted inside the request that completes the upload.
5. **Use.** Tutor, Teach-me and Summarise refer to a material **by id**. The server pulls only the relevant chunks, as `relevantExcerpts` already does for TXT and DOCX. So a request carries a few kilobytes, not the file again. Where the whole document must go to the model, upload it once to the model provider's file store and reuse the reference. Verify the provider's current file API at implementation time.

### Data and security

- **Bucket** `materials`: private, with no public URLs. Row-level security on `storage.objects` so that a user can only read and write under their own `<user id>/` prefix. The service role is used only by the worker.
- **Tables (new migration, not written yet):** `materials (id, user_id, subject_id, name, mime, size_bytes, pages, status, error, created_at, processed_at)` and `material_chunks (material_id, idx, page, text)`, both with RLS limited to `user_id = auth.uid()`.
- The learner's synced state keeps only the material id and title, not file contents. This also stops the state document growing towards its 1.5 MB warning.
- Scan files before processing if the plan offers it. In any case, never serve uploaded files back with an executable content type; always use `Content-Disposition: attachment`.
- **Deletion.** Removing a material deletes the object and its chunks. Account deletion cascades through `user_id` (the storage prefix must be removed by the worker or the account-deletion route).
- **Privacy.** Uploaded notes may contain other people's copyrighted material. Keep them private to the uploader; this design never publishes them. Update the privacy policy to say files are stored and for how long.

### Cost and limits (check before building)

Storage size, egress and the maximum object size depend on the Supabase plan in use. AI processing of long documents is the main variable cost: extraction is cheap, but sending whole documents to a model is not. Retrieval of the relevant chunks keeps per-question cost close to today's. Count uploads against the existing daily quota table, adding a `feature = 'upload'` row, so cost stays bounded.

## 3. Rollout plan

1. Migration: bucket policy, `materials`, `material_chunks`, and the `upload` quota feature. Apply on staging first.
2. `/api/uploads/start` and `/api/uploads/complete`, plus a worker for PDF, DOCX and TXT text extraction (no OCR in the first version).
3. Subject → Materials uses the new flow: real progress, status chips (Uploading, Processing, Ready, Failed), and Summarise for PDFs.
4. Tutor attachments: small images (under 3 MB) keep the current one-step path, which is quick for "what's this diagram?"; everything else uses a material id.
5. Later: OCR for scanned pages, and a per-material quiz generator.

## Approvals needed

- Creating a Supabase Storage bucket and applying the new migration (on staging, then production).
- Any paid plan change, or an OCR service, if the free limits are not enough.
- A privacy policy update describing file storage and retention.
