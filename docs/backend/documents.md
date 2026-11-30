# Documents API

## Goal and references

Port the Documents routes from `E:/Programming/Care Guilde/backend/invoicehub/urls.py` and `documents/api.py`. The frontend Documents page and services are placeholders. Manual invoice management belongs to the separate invoice app.

This workspace uses UUIDv7 models, per-account access, and Celery for both processing and deletion. The reference uses shared records and RQ for processing.

## Routes and API contract

All routes require the existing JWT or session authentication. Unauthenticated requests return 401. Resources outside the signed-in account return 404.

| Method and path | Request | Success |
| --- | --- | --- |
| GET /api/documents/ | offset, limit, q, kind, status, mode | 200 with count, results, status_counts, deletable_count |
| POST /api/documents/ | multipart files, 1�20 uploads | 202 with results |
| GET /api/documents/{id}/ | offset/limit or positive source position | 200 with summary, source_count, invoices, events or position, label, text |
| GET /api/documents/{id}/file/ | none | 200 attachment, 404 for missing file |
| POST /api/documents/{id}/retry/ | none | 202 with summary |
| DELETE /api/documents/{id}/ | none | 202 with deletion job |
| POST /api/documents/bulk-delete/ | 1�100 unique UUIDs in ids, or all=true with filters and count | 202 with deletion job |
| GET /api/document-deletions/{id}/ | none | 200 with deletion job |

Summary fields are id, name, kind, status, progress, attempt, error, created, and invoice_count. Semantic search adds score based on indexed invoice terms. Processing filters and counts include queued records. Offset defaults to 0 and limit defaults to 25 for collection and 10 for detail. Limits are capped at 100. Status counts cover all documents owned by the current account. Embedded invoices expose id, source, data, revision, issues, review, and comparisons. Invoice data includes invoice_number, invoice_date, supplier, customer, subtotal, tax, total, currency, and line_items. Line items contain description, quantity, unit_price, and amount. Comparisons expose document_id, name, invoice_id, source, type, status, and fields. Events include created, kind, message and details. Deletion jobs expose id, status, deleted, skipped, cleanup_failures, and error.

Accepted extensions are PDF, JPEG, PNG, TIFF, CSV, XLS and XLSX. Empty or unsupported uploads, files above 100 MiB, batches above 200 MiB, invalid bulk IDs, and invalid source positions return 400. Malformed route UUIDs return 404. Deleting active documents, retrying a nonfailed document, or confirming a stale filtered selection returns 409. Unknown sources return 404. Serializer errors use field keys or non_field_errors. Business conflicts use an error field.

Processing publishes after commit and persists original files, parsed sources, invoices, and events. The worker reads OPENAI_API_KEY and OPENAI_MODEL from backend configuration. With a key, it sends parsed invoice text to OpenAI for structured extraction. Without a key it uses local extraction. Failed attempts can be retried. Deletion runs after commit, cascades document data and cleans up uploaded files. Workers guard duplicate deliveries and scope deletion and comparison queries by owner.

## Acceptance criteria

1. An unauthenticated client receives 401 and authenticated clients can access only their own documents and jobs.
2. An authenticated client can upload a valid batch, receive queued records and download each original. Invalid batches create no records.
3. List filters, pagination, text search and semantic ranking select only matching owned records. Detail returns extracted invoices, events or the selected source.
4. Only failed documents can be retried and the next attempt is published after commit.
5. Explicit and filtered deletion create pollable jobs and reject active, missing or stale selections.
6. Workers persist parsed results, report processing failures, and remove database records and files on deletion. Repeated delivery preserves the result.

### Extraction dependency recovery

The reference project supports choosing local extraction and expects Tesseract on `PATH` or in the process environment. This workspace uses the existing local parser to recover from the observed provider authentication failure, and discovers a standard Windows OCR installation. The upload, detail, and retry routes retain their existing fields, permissions, and status codes.

7. When OpenAI returns HTTP 401, the worker persists local results for the affected invoice and continues locally for the rest of that document. Document activity records the fallback without exposing credentials or provider response content.
8. An image or scanned PDF can complete when Tesseract is installed under Program Files on Windows and absent from `PATH`. An explicit `TESSERACT_CMD` from the process environment or `.env.development` takes precedence.
9. When OCR cannot find the configured executable, the document detail reports the missing dependency in `error`. The original upload is available for retry after worker configuration is repaired.

## TODOs

- [ ] Run API tests for AC1�AC5 in Red and Green.
- [x] Run worker tests for AC6, including the OpenAI request with a mocked response.
- [x] Add models, migration, serializers, ViewSets, extraction and tasks.
- [x] Verify backend and Nginx/Compose paths.
- [x] Run `test_openai_authentication_failure_uses_local_extraction` for AC7 in Red and Green.
- [x] Run `test_scanned_pdf_and_image_frames_use_ocr` and `test_explicit_ocr_command_is_used` for AC8.
- [x] Run `test_missing_ocr_reports_configuration_error` for AC9 in Red and Green.
- [x] Verify backend checks and processing with the installed Windows OCR executable and the Compose worker.

## Verification

### Extraction dependency recovery

- Red. A simulated OpenAI 401 failed the document, the worker ignored the Django OCR setting, and a missing executable produced a generic error.
- Green. All three regression tests passed. The configured Windows executable resolved to Program Files with no Tesseract on `PATH`. Real OCR passed for the scanned PDF, JPG, PNG, and multi-frame TIFF. The OpenAI 401 test used a simulated response.
- `python manage.py check`, `python manage.py makemigrations --check --dry-run`, and `python manage.py test` passed. All 42 tests ran without skips.
- Built the backend image and started the worker and its dependencies in an isolated Compose project. The worker consumed a job through Redis and extracted `DEMO-10012` from the scanned PDF fixture.

### Documents guide implementation

The [requirements guide](../reviews/documents-requirements-guide.pdf) and [design guide](../reviews/documents-design-guide.pdf) specify a source-led review workflow. The earlier project at `E:/Programming/Care Guilde` uses a drawer and inline editing. This workspace retains addressable Documents and Invoice editor routes and returns users to their selected result.

- B1. Authenticated Documents detail and the Invoice review queue report the same open validation, source classification, duplicate and mismatch reasons. Owner boundaries apply to peers and decisions. Corrections and exclusions update both surfaces.
- B2. Document register and detail report whole-document numbered, unclassified source and open review counts. Detail accepts `result` (invoice UUID) and returns the effective `result_offset`, with open results first. Source responses keep their existing contract. A missing or excluded selection falls back to the requested page.
- B3. Comparisons expose both values, currencies and original source labels. PATCH /api/invoices/{id}/ with `revision`, `comparison_id` and `comparison_version` records acknowledgement of the current evidence and returns 200. A stale invoice or changed evidence returns 409, an unavailable peer returns 404, and malformed or mixed decision payloads return 400. Decisions persist against both records and changed evidence reopens review.
- B4. GET /api/documents/?ids=… returns live summaries for up to 20 comma-separated UUIDs independent of the register filters. Invalid input returns 400 and foreign or removed IDs are omitted. Register search adds match context with invoice or source links when available.

- [x] B1–B3. Test both queues, whole-document counts, source classification, comparison evidence, acknowledgement, changed evidence and owner isolation in the Documents API tests.
- [x] B4. Test batch ID filtering and search evidence in the Documents API tests.
- [x] Implement shared review, revision-checked decisions and register/detail responses.
- [x] Verify focused and full Django checks and the existing Nginx API paths.

#### Guide verification

- Red. The two new API tests failed because comparison-only invoices were missing from review and the batch lookup returned no rows under an unrelated status filter.
- Green. `python manage.py check`, `python manage.py makemigrations --check --dry-run` and all 38 Django tests passed locally and in the production image. Added real PDF, scanned PDF, JPG, PNG, TIFF, XLS, multi-sheet XLSX and corrupt-file coverage.
- Both production images built. A Compose smoke test through Nginx processed six fixtures using Redis and Celery, confirmed PDF/Excel review parity, classified the Cedar opening section without modifying the 200-page original, and retried a file successfully after restoring the broker.
- The [evaluation replay](../reviews/documents-evaluation.md) records extraction and search measurements. Live provider scoring and worker interruption recovery remain open.

### Initial intake verification

- Red. The authenticated upload, processing and deletion setup returned 501 in three cases after route stubs were added. The unauthenticated case returned 401.
- Green. All seven focused tests and all 24 backend tests passed. Django system checks passed and the migration check detected no drift.
- Both Docker images built. Compose supplies the existing OpenAI variables to the worker and mounts the same database and media volume on the API and worker. Tesseract is included in the backend image for OCR.
- Live structured extraction used a synthetic invoice and returned HTTP 401 with the key from the development environment. The mocked OpenAI test passed.
- Compose smoke. The production stack became healthy. Both Documents URLs returned 401 through Nginx without authentication. A JWT-authenticated CSV upload was processed by Celery, returned the expected invoice number, downloaded intact, and was deleted with zero cleanup failures. The seven Documents tests also passed inside the production container.
- The built backend image passed the CI-equivalent Django system check, migration check, and full 24-test suite using a temporary SQLite path. OpenAI extraction uses the Chat Completions structured response format documented in the [OpenAI API reference](https://developers.openai.com/api/reference/resources/chat/subresources/completions/methods/create).
