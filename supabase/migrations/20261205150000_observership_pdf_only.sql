-- Observership CVs: PDF only (owner's decision, 2026-12-05).
-- The pilot runs without an antivirus scanner, so Word files are no longer
-- accepted. The upload route enforces the same rule and refuses PDFs that carry
-- scripts, launch actions, embedded files, rich media or XFA forms; staff open
-- CVs in the browser's PDF viewer. Rollback: re-add the docx MIME type here and
-- in CV_TYPES.

update storage.buckets
set allowed_mime_types = array['application/pdf']
where id = 'sst-observership-cv';
