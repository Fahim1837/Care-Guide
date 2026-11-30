# Invoice API

## Goal and references

Create an account-scoped invoice register and downloadable invoice PDFs. The completed project at `E:/Programming/Care Guilde` supplies the list, search, edit, delete and optional source document interactions. This project uses UUIDv7 identifiers and shares the extracted invoice model with the [Documents API](documents.md). The private [invoice section](../frontend/invoices.md) consumes this API. Preview and download render PDFs from the stored invoice fields, including for manual entries and invoices extracted from spreadsheets or images. The [design review](../reviews/invoice-design-review.pdf) adds source classification and print improvements beyond the reference register.

## Routes and API contract

All endpoints require JWT or session authentication. The API returns 401 without authentication and 404 for unknown or other accounts' invoices and source documents.

| Method and path | Request | Success |
| --- | --- | --- |
| GET /api/invoices/ | Optional q, offset, limit, review and excluded. Both filters are booleans and default to false | 200 with count, total_count, review_count, excluded_count and results |
| POST /api/invoices/ | Invoice fields below | 201 with the new invoice |
| GET /api/invoices/{id}/ | None | 200 with the invoice |
| PATCH /api/invoices/{id}/ | Invoice fields or classification to change and current revision | 200 with the updated invoice and incremented revision |
| DELETE /api/invoices/{id}/ | None | 204 with an empty body |
| POST /api/invoices/bulk-delete/ | ids, an array of 1–100 unique UUIDs | 204 with an empty body |
| GET /api/invoices/{id}/preview/ | None | 200 application/pdf with inline disposition |
| GET /api/invoices/{id}/download/ | None | 200 application/pdf with attachment disposition |

Search matches the invoice name, purchase order, its saved invoice data, or the source document name. With review=true, results contain only invoices that need review. Results are newest first. Offset defaults to 0 and limit to 25. Limit accepts 1–100 and offset accepts 0–100,000. The maximum query length is 200 characters. Invalid list inputs return 400. Count reflects the filtered result. Total_count and review_count cover the signed-in account independently of search, review filter and pagination. List data contains invoice_number, invoice_date, customer, supplier, total and currency. Full responses also include subtotal, tax and line_items. Invoice records expose id, name, purchase_order, end_date, document_id, document_name, source, data, issues, review and revision.

Clients can submit name (up to 255 characters), purchase_order (up to 100), end_date (ISO date or null), document_id (UUID or null) and data. Create requires a data object. Missing data fields start as null, with an empty line_items array. Each of the eight header fields and the four line item fields (description, quantity, unit_price, amount) accepts a string up to 500 characters or null. The array accepts up to 10,000 items. PATCH merges supplied header fields and replaces line_items when supplied. Omitted metadata and source links are preserved. Invalid input, including a missing revision for PATCH, returns 400. A stale revision returns 409. Billing inconsistencies are saved as review issues so users can save incomplete invoices.

Extracted invoices retain their existing IDs and receive their source document's owner during migration. New invoices are owned by their creator, including manual invoices without a source. A linked invoice follows the source document's existing cascade delete behavior. Deleting an invoice preserves its source. Edits refresh validation and search data and record a correction event for linked invoices. PDF requests are synchronous and use the latest saved values, a safe filename, and private no-store caching.

Bulk deletion is synchronous and atomic. Invalid or duplicate IDs return 400. If any invoice is missing or belongs to another account, the request returns 404 without removing any records. Source documents are preserved.

- Excluded sections are counted independently as `excluded_count`. Active account counts and the review filter exclude those sections. Search and pagination apply to the selected collection. With `excluded=true`, the excluded collection takes precedence.
- List and detail expose `classification` (`unclassified`, `invoice`, `excluded`), nullable `document_kind`, and nullable `source_location` (`kind`, `start`, `end`, `label`, and `first_label`). Locations are derived from recorded extraction labels. Manual links and unrecognized locations use null.
- PATCH accepts optional `classification` (`invoice` or `excluded`) with the existing revision. Only an owned extracted record with its original source can be classified. Invalid states or attempts to classify a manual record return 400. Stale revisions return 409. The migration initializes existing records as `unclassified`. Source changes clear extraction provenance and classification. A classification decision increments the revision and records a document event. Excluded sections remain retrievable and restorable. PDF endpoints return 404 for excluded sections.
- Document detail reports `excluded_count` separately and its invoice results and comparison peers omit excluded records. The existing document detail endpoint also accepts an exact `source_label` (1–200 characters) to retrieve the first matching source unit using the existing source response shape, returning 404 for unknown labels.
- `review` and `review_reasons` use the same validation, source classification, and open comparison rules as Documents. Full invoice responses also include comparison evidence. Send `revision`, `comparison_id` and `comparison_version` alone to acknowledge the current evidence. See [Documents review contract](documents.md#documents-guide-implementation).

## Acceptance criteria

1. Authenticated users can list, search and page through their manual and extracted invoices. Other accounts' records and PDFs return 404.
2. Clients can create manual or linked invoices. Invalid payloads and foreign source links have no persisted effect.
3. PATCH updates only supplied values, increments revision, updates review/search state and records linked corrections. Stale writes return 409.
4. DELETE removes the invoice while preserving its source.
5. Preview and download return the same saved invoice as a PDF with billing parties, item columns, and totals. Line items and long values remain readable across multiple pages. Each endpoint uses its documented disposition.
6. Bulk delete removes all requested owned invoices and preserves sources. Invalid, missing, or foreign IDs leave the selection intact.
7. The register includes supplier and customer and returns account-scoped total and review counts. The review filter composes with search before pagination and invalid filter values return 400.
8. An account can classify and restore an extracted section with its current revision. Counts and document details reflect the decision, both records and original uploads are preserved, and unowned or invalid decisions are rejected.
9. PDF and spreadsheet locations identify their starting source. A PDF with multiple line-item pages repeats the invoice number and column headings, includes page numbers and a currency total, sets a document title, and omits the internal name.

## TODOs

- [x] Verify AC8 with `test_classifies_extracted_sections_and_preserves_the_original`.
- [x] Verify AC9 with `test_spreadsheet_location_is_cleared_when_source_changes` and `test_printed_pages_identify_the_invoice_and_omit_internal_name`.
- [x] Add classification state, source metadata, document counts, and print layout.
- [x] Run backend and deployed API checks for the redesign.

- [x] Verify AC7 with the register API test and implement the review filter and counts.
- [x] Verify AC1–AC2 with register, validation and ownership API tests.
- [x] Verify AC3–AC4 with correction and deletion API tests.
- [x] Verify AC5 with parsed PDF API tests.
- [x] Add data migration, serializers, routes and PDF rendering.
- [x] Run full backend and Nginx/Compose verification.
- [x] Extend the register API test for AC1 to assert customer and purchase order.
- [x] Extend AC5 with document layout, preview/download parity, and long-value PDF tests.
- [x] Test AC6 with bulk deletion validation, ownership, atomicity, and source preservation.
- [x] Implement bulk deletion and add its route to the Nginx smoke check.

## Verification

- Red. Classification and source tests failed on the absent `source_location` field. The parsed PDF had an empty title.
- Green. Django checks, migration drift check, 9 focused invoice API tests and all 33 backend tests passed.
- The isolated production Compose stack served the register and invoice deep links through Nginx. Its worker processed the supplied 200-page Cedar Logistics report. Supplier search found `BOOK-2026-012` on pages 187–200 with 28 line items. Inline and attachment PDFs passed page heading, currency, metadata and cache assertions. Excluding pages 1–24 reduced the invoice count from 13 to 12, preserved the original and reversed on restore.

- Review filter Red. The register response omitted the supplier field. Green. All 30 backend tests passed, with Django system checks and migration drift checks. Chromium received a successful review-filtered response from the live local API.

- Register refinement. The API case initially failed because list data omitted customer. The updated endpoint passed all 30 backend tests, Django system checks, and the migration drift check. The live authenticated endpoint returned both customer and purchase order fields.

- Red. All four API cases failed against the authenticated 501 stubs at their first expected business response. The unauthenticated request already returned 401.
- Green. `python manage.py test invoice documents --noinput` passed all 11 focused tests. `python manage.py check` and `python manage.py makemigrations --check --dry-run` passed. `python manage.py test --noinput` passed all 28 tests.
- A migration smoke test created a linked invoice on the original schema and verified that migration preserved its ID, data and source, backfilled the source owner, and allowed standalone invoices.
- Both Docker images built. The isolated production Compose stack passed Nginx checks for unauthenticated invoice requests, authenticated invoice creation, PDF preview and PDF download. The smoke test parsed the returned PDFs and checked their content, dispositions and cache headers.
- Invoice section Red. The bulk delete test failed with 501 on authenticated requests. The PDF layout test failed at the billing heading assertion, and a PDF probe exposed clipping in long unbroken values.
- Invoice section Green. `python manage.py check` and `python manage.py makemigrations --check --dry-run` passed. `python manage.py test --noinput` passed all 30 tests.
- Both production images built. An isolated Compose run through Nginx verified authenticated creation, revision updates, inline and attachment PDFs with matching content, single deletion, and atomic bulk deletion. An unauthenticated bulk request returned 401.

