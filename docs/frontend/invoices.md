# Invoice section

## Goal and references

Manage manual and extracted invoices from the private workspace. The reference project at `E:/Programming/Care Guilde` provides a searchable register, source selection, form editing, and single deletion. This feature adds bulk selection, a separate PDF preview, and PDF download. See the [Invoice API](../backend/invoices.md).

## Routes and API contract

- `/invoices` lists and searches with GET /api/invoices/ using q, offset and limit. The page size is 25. Selection applies to the current page and clears on page or search changes.
- `/invoices/new` creates with POST /api/invoices/. `/invoices/{id}/edit` loads the full invoice and PATCHes it with the revision that initialized the form. Save returns to the register with feedback. The optional source selector uses the account-scoped document list.
- `/invoices/{id}/preview` displays the authenticated inline PDF. The download action requests the attachment PDF. Both use the same saved invoice layout.
- Individual deletion uses DELETE on the invoice detail. Bulk deletion posts selected UUIDs as ids to /api/invoices/bulk-delete/. Both require confirmation and refresh the register after success.

The form accepts optional invoice fields. Name is limited to 255 characters, purchase order to 100, and invoice data and line item fields to 500 each. End date must be a calendar date if entered. Issue date accepts text from existing extracted invoices. The source can be cleared. The form supports up to 10,000 line items and preserves input when saving fails. The register displays loading, empty, error, and result states. Preview and edit provide loading and retryable error states. On a revision conflict the user can explicitly discard their draft and reload the saved invoice.

## Acceptance criteria

1. Users can search the register, page through results, and distinguish an empty register from an empty search.
2. Users can create an invoice with line items and edit saved values. Edit submits the loaded revision and keeps unsaved changes on a conflict.
3. Preview displays the actual server-generated PDF. Download saves a PDF from the dedicated attachment endpoint.
4. Users can cancel or confirm deletion of a single invoice or the selected page rows. Successful deletion updates the visible results.
5. The form rejects invalid values and renders submission errors without losing the draft.

## TODOs

- [x] Test AC1 with register search and pagination.
- [x] Test AC2 and AC5 with create, edit, conflict recovery, server field errors, and schema validation cases.
- [x] Test AC3 with PDF preview and download.
- [x] Test AC4 with individual and bulk confirmation.
- [x] Implement routes, API services, query hooks, invoice views, and form schema.
- [x] Run frontend checks and Nginx deep-link smoke checks.

## Verification

- Red. The six initial route and interaction tests failed at their first expected invoice view or control.
- Green. `pnpm test` passed all 24 frontend tests. `pnpm lint` and `pnpm build` passed. Vite emitted a chunk-size warning.
- The production Compose smoke check served the frontend through Nginx on the register, create, edit, and preview deep links. The same stack served the authenticated PDFs and deletion API.
