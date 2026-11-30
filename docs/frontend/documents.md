# Documents section

## Goal and references

Manage uploaded files, inspect extraction results, and open the associated invoices from the private workspace. The reference at `E:/Programming/Care Guilde/frontend/src/main.jsx` uses an overlay for details and inline invoice edits. This workspace provides a private detail URL and links to the Invoice section for invoice preview and editing. The [Documents API](../backend/documents.md) supplies the existing contract.

## Routes and API contract

- At `/documents`, GET /api/documents/ with q, mode (keyword or semantic), kind, status, offset and limit returns count, results, status_counts and deletable_count. Active processing includes queued files. The register polls while the account has active documents.
- Upload posts multipart fields named files to /api/documents/. The client checks 1–20 supported nonempty files, 100 MiB per file and 200 MiB per batch. The server returns 202 and worker progress appears in the register.
- At `/documents/{id}`, GET /api/documents/{id}/ returns paginated extracted invoices, comparisons, source count and recent activity. A positive source position (bounded by source count) requests label and extracted text via the same endpoint. Download uses GET /api/documents/{id}/file/. Retry uses POST /api/documents/{id}/retry/ and is available for failed uploads.
- Deleting a single inactive document sends DELETE /api/documents/{id}/. For selected page IDs or all eligible filtered records, POST /api/documents/bulk-delete/ uses ids or all, count and filters. Confirmations describe the linked invoices also removed. The server returns a job and the UI polls GET /api/document-deletions/{id}/ through completion or failure. A stale or active selection can return 409. Failed job polling offers retry and completion displays deleted, skipped and cleanup failure counts.

The register and detail show loading, empty and retryable error states. File selection is retained on upload failure. No external network service is required for local rule-based extraction.

## Acceptance criteria

1. Users can search, filter and page the register and see queued, processing, completed and failed states.
2. Users can select and upload supported files. Invalid selections are rejected before upload and successful uploads refresh the register.
3. Detail shows extracted results, events and source text. Users can download the original and retry a failed upload.
4. Users can confirm single, selected and filtered deletion. Active documents cannot be selected. Deletion job outcomes are shown and the register refreshes.
5. The copied reference fixtures include ordinary files, a corrupt PDF, and the Cedar Logistics report book, and can be uploaded independently.

## TODOs

- [x] Test AC1 with register search, pagination and status filtering.
- [x] Test AC2 with schema boundaries, validation and multipart upload.
- [x] Test AC3 with detail, source, download and retry.
- [x] Test AC4 with deletion selection and job completion.
- [x] Implement typed services, polling hooks, private routes, upload form and views.
- [x] Verify AC5 fixture checksums and exercise uploads through the stack.
- [x] Run frontend checks and Nginx smoke verification.

## Verification

- Red. The seven initial component cases failed at missing Documents views or controls.
- Green. All 32 frontend tests passed, along with `pnpm lint` and `pnpm build`. Vite emitted a chunk-size warning.
- Fixture checksums matched the originals. Both production images built. An isolated Compose stack served the register and detail deep links through Nginx and processed all eight uploads with the local Celery extraction path. Seven completed, including JPEG OCR and all 200 sources in the report. The corrupt PDF failed again on retry and was deleted with zero cleanup failures. The smoke test also checked duplicate comparison, source text and byte-for-byte original download.
