# Invoice section

## Goal and references

Manage manual and extracted invoices from the private workspace. The reference project at `E:/Programming/Care Guilde` provides a searchable register, source selection, form editing, and single deletion. This feature adds bulk selection, a separate PDF preview, and PDF download. See the [Invoice API](../backend/invoices.md).

## Routes and API contract

- `/invoices` lists and searches with GET /api/invoices/ using q, offset and limit. The page size is 25. Selection applies to the current page and clears on page or search changes.
- `/invoices/new` creates with POST /api/invoices/. `/invoices/{id}/edit` loads the full invoice and PATCHes it with the revision that initialized the form. Save returns to the register with feedback. The optional source selector uses the account-scoped document list.
- `/invoices/{id}/preview` displays the authenticated inline PDF. The download action requests the attachment PDF. Both use the same saved invoice layout.
- Individual deletion uses DELETE on the invoice detail. Bulk deletion posts selected UUIDs as ids to /api/invoices/bulk-delete/. Both require confirmation and refresh the register after success.

The form accepts optional invoice fields. Name is limited to 255 characters, purchase order to 100, and invoice data and line item fields to 500 each. Issue date and end date use calendar inputs. A legacy unparseable issue date is shown alongside the input and preserved on PATCH until a replacement date is chosen. A single searchable source picker can set or clear the document link. The form supports up to 10,000 line items and preserves input when saving fails. The register displays loading, empty, error, and result states. Preview and edit provide loading and retryable error states. On a revision conflict the user can explicitly discard their draft and reload the saved invoice.

## Acceptance criteria

1. Users can search the register, page through results, and distinguish an empty register from an empty search.
2. Users can create an invoice with line items and edit saved values. Edit submits the loaded revision and keeps unsaved changes on a conflict.
3. Preview displays the actual server-generated PDF. Download saves a PDF from the dedicated attachment endpoint.
4. Users can cancel or confirm deletion of a single invoice or the selected page rows. Successful deletion updates the visible results.
5. The form rejects invalid values and renders submission errors without losing the draft.
6. The register displays customer or supplier with a PO when available, renders USD totals with a dollar sign, and uses bold 14px column titles with wider invoice-page gutters.
7. The editor gives line items, totals and save actions a unified layout. Both dates are calendar controls and source search and selection share one control.
8. The register shows formatted money and dates, linked invoices and secondary filenames, a prominent review badge, review tabs, account counts, Enter-to-search and an overflow action menu.
9. The editor places save controls above one invoice sheet ordered by source, parties and metadata, line items, and bottom-right totals. Numeric inputs align right and the responsive layout preserves the existing data contract.

## TODOs

- [x] Verify AC8 and AC9 with register and editor tests and browser checks.
- [x] Test AC1 with register search and pagination.
- [x] Test AC2 and AC5 with create, edit, conflict recovery, server field errors, and schema validation cases.
- [x] Test AC3 with PDF preview and download.
- [x] Test AC4 with individual and bulk confirmation.
- [x] Implement routes, API services, query hooks, invoice views, and form schema.
- [x] Run frontend checks and Nginx deep-link smoke checks.
- [x] Test and implement AC6 and AC7, including calendar boundaries, legacy date preservation and a searchable source picker. Run both suites and verify the register and editor in Chromium.

## Verification

- Red. The six initial route and interaction tests failed at their first expected invoice view or control.
- Green. `pnpm test` passed all 24 frontend tests. `pnpm lint` and `pnpm build` passed. Vite emitted a chunk-size warning.
- The production Compose smoke check served the frontend through Nginx on the register, create, edit, and preview deep links. The same stack served the authenticated PDFs and deletion API.
- Refinement Red. The register lacked a customer cell, the issue-date input used text, and the schema accepted an invalid calendar date.
- Refinement Green. All 33 frontend tests, lint, and build passed. Chromium verified bold 14px column headings, wider gutters, dollar-formatted totals, calendar inputs, source selection, the desktop totals panel, and mobile line-item scrolling. Vite reported a bundle-size warning.
- Hierarchy Red. The register tests exposed the raw date, row preview behavior, and missing action menu.
- Hierarchy Green. All 34 frontend tests passed, along with lint and build. Chromium verified the live account summary and review filter, overflow menu, row preview, editor width, top save action, numeric alignment, and mobile scrolling. Vite still reported a bundle-size warning.
