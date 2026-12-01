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

Summary fields are id, name, kind, status, progress, attempt, error, created, and invoice_count. Semantic search adds a score from source embeddings or indexed invoice terms. Processing filters and counts include queued records. Offset defaults to 0 and limit defaults to 25 for collection and 10 for detail. Limits are capped at 100. Status counts cover all documents owned by the current account. Embedded invoices expose id, source, data, revision, issues, review, and comparisons. Invoice data includes invoice_number, invoice_date, supplier, customer, subtotal, tax, total, currency, and line_items. Line items contain description, quantity, unit_price, and amount. Comparisons expose document_id, name, invoice_id, source, type, status, and fields. Events include created, kind, message and details. Deletion jobs expose id, status, deleted, skipped, cleanup_failures, and error.

Accepted extensions are PDF, JPEG, PNG, TIFF, CSV, XLS and XLSX. Empty or unsupported uploads, files above 100 MiB, batches above 200 MiB, invalid bulk IDs, and invalid source positions return 400. Malformed route UUIDs return 404. Deleting active documents, retrying a nonfailed document, or confirming a stale filtered selection returns 409. Unknown sources return 404. Serializer errors use field keys or non_field_errors. Business conflicts use an error field.

Processing publishes after commit and persists original files, parsed sources, invoices, and events. The worker reads OPENAI_API_KEY and OPENAI_MODEL from backend configuration. With a key, it sends parsed invoice text to OpenAI for structured extraction. Without a key it uses local extraction. Failed attempts can be retried. Deletion runs after commit, cascades document data and cleans up uploaded files. Workers guard duplicate deliveries and scope deletion and comparison queries by owner.

### Batch processing, extraction, and search

The completed reference checkout at `E:/Programming/Care Guilde` uses LangChain for structured extraction and a named RQ queue. This checkout used raw OpenAI HTTP requests and the default Celery queue. Two local workers responded on that queue. Long invoice groups could omit their middle text, and Concept search used an invoice term index.

`POST /api/documents/` still accepts 1–20 multipart `files` and returns 202 with `results`. Validation, upload size limits, download, permissions, and status shapes stay as specified above. Each committed file gets its own task on the configured Care Guide queue and can complete or fail independently. A failed publication leaves the original available for retry and returns the current per-file status. Files are written before the short SQLite transaction that commits the batch records and queued events.

With an OpenAI key, use LangChain structured extraction on chunks of up to 12,000 characters from each invoice group in source order. Retain the complete source and preserve line order and repeated line items. Conflicting extracted fields remain unset. If the provider fails, keep local extraction available for the affected document and record the fallback without exposing provider details. See the [LangChain structured output integration](https://docs.langchain.com/oss/python/integrations/chat/openai#structured-output).

Index chunks of up to 1,600 characters from the original parsed sources using LangChain when an OpenAI key is configured. Store normalized 256-dimensional vectors from `text-embedding-3-small` with the source and character offsets. `GET /api/documents/?mode=semantic&q=…` ranks owned results by cosine similarity alongside existing invoice term matches. A vector result returns the existing `match` fields with `kind: "concept"`, `position`, `source_label` and a snippet from the winning chunk. Historical records and provider failures retain term search. See the [LangChain embedding integration](https://docs.langchain.com/oss/python/integrations/embeddings/openai) and the [frontend Documents spec](../frontend/documents.md).

#### Batch processing acceptance criteria and checklist

- AC-10. A multipart upload with several valid files persists every original and enqueues each file after commit. If one publication fails, the other publications still run and the failed original can be downloaded and retried.
- AC-11. The worker consumes the same Care Guide queue as the web process. In a batch with valid and corrupt files, the valid files complete and the corrupt file reports its own failure.
- AC-12. LangChain receives bounded requests spanning the beginning, middle, and end of a long invoice. The saved invoice retains middle line items and repeated rows, and provider failure leaves local results available.
- AC-13. The worker saves embeddings with source locations. A Concept search can find an owned source without shared search terms, ignores foreign sources, and keeps invoice term search available when the embedding provider fails.

- [x] AC-10. Run `test_batch_keeps_originals_when_one_publication_fails` in Red and Green.
- [x] AC-11. Run `test_celery_routes_to_a_workspace_queue` in Red and Green, then verify the dedicated queue with Redis-backed Compose.
- [x] AC-12. Run `test_long_invoice_sends_all_chunks_to_langchain` in Red and Green and verify provider fallback with `test_openai_authentication_failure_uses_local_extraction` and the Compose smoke test.
- [x] AC-13. Run `test_worker_saves_embeddings_with_source_offsets`, `test_invalid_embeddings_leave_the_invoice_available`, and `test_concept_search_returns_owned_chunk_and_falls_back_to_invoice_terms` in Red and Green.
- [x] Implement the dedicated queue, post-commit batch publication, structured extraction, and source embeddings migration and search.
- [x] Run the backend checks and verify the multipart API through Nginx.

#### Batch processing verification

- Baseline. Two local workers subscribed to the default `celery` queue. Redis responded and the local database contained three completed documents. The original failure remains unverified.
- Red. Tests exposed file I/O inside the upload transaction, the missing queue setting, skipped LangChain extraction, missing embeddings and source matches, and the worker failing on a malformed vector.
- Green. `python manage.py check`, `python manage.py makemigrations --check --dry-run`, and `python manage.py test` passed on Windows and in the backend image, with 48 tests on each platform. The backend image also passed `python -m pip check`. Synthetic XLS, low-contrast PNG and scanned PDF fixtures restored the existing format checks.
- Frontend compatibility. The frontend image built and `pnpm test` and `pnpm lint` passed in the Docker build stage, with 45 tests.
- Compose. Redis, Django, Celery and Nginx became healthy. Worker inspection confirmed `care-guide-2-documents`. A three-file multipart upload completed both CSVs, failed the corrupt PDF independently, and preserved all originals. A synthetic OpenAI endpoint exercised successful structured extraction, HTTP 429 fallback, and an embedded source match.
- Local. Applied `documents.0005_source_embeddings` and confirmed a fresh Windows worker subscribed to `care-guide-2-documents`.

## Acceptance criteria

1. An unauthenticated client receives 401 and authenticated clients can access only their own documents and jobs.
2. An authenticated client can upload a valid batch, receive queued records and download each original. Invalid batches create no records.
3. List filters, pagination, text search and semantic ranking select only matching owned records. Detail returns extracted invoices, events or the selected source.
4. Only failed documents can be retried and the next attempt is published after commit.
5. Explicit and filtered deletion create pollable jobs and reject active, missing or stale selections.
6. Workers persist parsed results, report processing failures, and remove database records and files on deletion. Repeated delivery preserves the result.

### Extraction dependency recovery

The reference project uses `pytesseract` to launch an installed executable. Care Guide uses the Tesseract engine from the `tesserocr` Python wheel and the project's pinned English language data. Workers load the data directly from `backend/documents/tessdata/`. The upload, detail, and retry routes retain their existing fields, permissions, and status codes.

`eng.traineddata` comes from [tessdata_fast 4.1.0](https://github.com/tesseract-ocr/tessdata_fast/releases/tag/4.1.0) and is distributed with its Apache 2.0 license. Its SHA-256 is `7d4322bd2a7749724879683fc3912cb542f19906c83bcc1a52132556427170b2`.

7. When OpenAI returns HTTP 401, the worker persists local results for the affected invoice and continues locally for the rest of that document. Document activity records the fallback without exposing credentials or provider response content.
8. Scanned PDFs, JPEGs, PNGs, and multi-frame TIFFs produce the expected invoices and source labels with no Tesseract executable, `PATH` entry, or command setting. The same Python dependency supplies the engine on supported Windows, Linux, and macOS wheel targets.
9. When the English data is missing or cannot be loaded, the document detail reports the missing OCR dependency in `error`. The engine uses a cooperative 45-second recognition deadline and reports a timeout when it cancels recognition. Both failures keep the original upload available for retry.

## TODOs

- [ ] Run API tests for AC1�AC5 in Red and Green.
- [x] Run worker tests for AC6, including the OpenAI request with a mocked response.
- [x] Add models, migration, serializers, ViewSets, extraction and tasks.
- [x] Verify backend and Nginx/Compose paths.
- [x] Run `test_openai_authentication_failure_uses_local_extraction` for AC7 in Red and Green.
- [x] Run `test_scanned_pdf_and_image_frames_use_ocr` and `test_explicit_ocr_command_is_used` for AC8.
- [x] Run `test_missing_ocr_reports_configuration_error` for AC9 in Red and Green.
- [x] Verify backend checks and processing with the installed Windows OCR executable and the Compose worker.
- [x] Restore Tesseract discovery removed by the settings rewrite in `236f1cd`. Run `test_windows_tesseract_is_discovered_without_path`, `test_explicit_tesseract_command_takes_precedence`, `test_tesseract_on_path_takes_precedence_over_windows_installation`, and `test_missing_tesseract_command_is_unset` in Red and Green for criteria 8 and 9.
- [x] Run the backend checks, real OCR fixtures, and a Compose worker smoke check for the restored discovery. See the outstanding build and suite issues below.
- [x] Run `test_scanned_pdf_and_image_frames_use_ocr`, `test_missing_ocr_data_reports_configuration_error`, and `test_ocr_timeout_preserves_original` in Red and Green for criteria 8 and 9.
- [x] Use the bundled Tesseract Python wheel and pinned English data, then verify Windows OCR, the Linux Compose worker, and the backend checks.

## Verification

### Extraction dependency recovery

#### Portable OCR verification

- Red. All four image formats failed when the worker could not run the configured executable. The old implementation ignored both the missing bundled-data path and the simulated recognition timeout.
- Green. All 13 focused tests passed. The real JPEG, PNG, multi-frame TIFF, and scanned PDF fixtures passed with an empty `PATH`, an invalid legacy command, and an invalid `TESSDATA_PREFIX`. The missing-data and timeout cases kept the original upload and recorded an actionable error. The retry API regression passed.
- The updated requirements installed in the Windows `.venv` and in the Linux image. `pip check` passed on Windows after aligning PyMuPDF to the version required by the existing `pymupdf4llm` and `pymupdf_layout` pins. The restarted Windows worker replied to `celery -A config inspect ping` on the development broker.
- `python manage.py check` and `python manage.py makemigrations --check --dry-run` passed. The full suite passed 47 of 50 tests. The two existing Celery configuration failures and the existing PostgreSQL closed-connection error reproduced.
- Linux Compose verified a retry through Redis after simulating missing language data on the first attempt. The Linux worker extracted `DEMO-10012` from the original scanned PDF with no Tesseract executable installed. The smoke image skipped `collectstatic` because the production image build reaches an existing `development_file` `NameError` in Django settings. macOS wheel availability was checked on PyPI.

#### Windows Tesseract discovery regression

- Red. With an empty `TESSERACT_CMD`, settings skipped both `PATH` and Program Files. The explicit command case passed.
- Green. All eight focused tests passed, including real OCR for the scanned PDF, JPG, PNG, and multi-frame TIFF, the existing missing-executable error, and the retry API.
- `python manage.py check` and `python manage.py makemigrations --check --dry-run` passed. The full 54-test run reported two existing Celery settings failures for the Windows pool and prefetch multiplier, and a PostgreSQL closed-connection error in `test_upload_list_download_and_owner_scope`. The PostgreSQL error reproduced with the original settings.
- The replacement local Celery worker discovered Tesseract under Program Files and became the sole consumer on the configured development queue.
- An isolated Compose worker loaded the current source and resolved `/usr/bin/tesseract` from `PATH`. After a simulated missing executable failed the first attempt, the retry API queued the same upload through Redis and the worker extracted `DEMO-10012` from the retained PDF. The smoke test used the existing backend image and a temporary SQLite database because a fresh image build was blocked by conflicting PyMuPDF and `pymupdf4llm` pins.

#### Original dependency recovery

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
