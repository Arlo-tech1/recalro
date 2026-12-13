# Recalro Library release checklist

## Verification before production merge
- Run `npm ci`, `node --test tests/*.test.js`, and syntax checks for all JavaScript files.
- Sign in with two separate test accounts. Upload a TXT file, a PDF, a PNG and a DOCX/PPTX. Download each PDF and inspect page margins, original content, official logo, watermark, campaign footer and clickable site link.
- Upload the same file twice under the same subject and verify only one ready document/object for that processing version.
- Confirm a second account cannot retrieve private metadata or objects. Sign in to the owner's account on a second browser and verify the file appears without reuploading.
- Review OCR text before saving. Verify no chat preambles, invented content, or unexplained output; compare equations, diagrams and numbers against the source. Standard PDF preserves original page appearance, including any original colours; image conversion uses grayscale. DOCX/PPTX extraction is text-only, not a layout-preserving converter. Legacy DOC/PPT requires export to PDF.
- Test course matching for correct and conflicting codes, unknown year and semester, and existing archived past questions.
- Assign moderation only to a verified staff user via trusted auth app_metadata (`recalro_library_admin: true`); never assign from self-editable user metadata. Refresh that user's session. Verify submission, inspection, approval, rejection, duplicate approval denial and withdrawal. Verify other users can save references only to approved documents.
- Verify storage metrics and daily cleanup logs. Do not run SQL DELETE directly against storage.objects; use the Storage API.
- Confirm responsive navigation and Library filters on mobile. No production merge until these checks pass.

## Current limits
Standard input and processed PDF: 25 MiB each. Office and OCR request: 3 MiB. Extracted text: 300 KiB. Private new uploads retain only branded PDFs; students keep originals. Duplicate detection is exact SHA-256 per owner, subject and generation variant; shared approvals enforce unique source hashes without making private files visible. No guaranteed compression ratio.
