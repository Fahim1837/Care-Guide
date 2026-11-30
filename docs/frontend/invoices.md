# Invoice section

## Goal and references

Manage manual and extracted invoices from the private workspace. The reference project at `E:/Programming/Care Guilde` provides a searchable register, source selection, form editing, and single deletion. The [design review](../reviews/invoice-design-review.pdf) adds responsive invoice records, evidence-based review and classification, and a saved PDF summary. See the [Invoice API](../backend/invoices.md).

## Routes and API contract

- `/invoices` lists and searches with GET /api/invoices/ using q, offset, limit, review and excluded. The page size is 25. The URL preserves the submitted query, filter and offset through edit and preview links. Selection applies to the current page and clears on page, filter or search changes.
- `/invoices/new` creates with POST /api/invoices/. `/invoices/{id}/edit` loads the full invoice and PATCHes it with the revision that initialized the form. Save returns to the register with feedback. The optional source selector uses the account-scoped document list.
- `/invoices/{id}/preview` displays the authenticated inline PDF. The download action requests the attachment PDF. Both use the same saved invoice layout.
- Individual deletion uses DELETE on the invoice detail. Bulk deletion posts selected UUIDs as ids to /api/invoices/bulk-delete/. Both require confirmation and refresh the register after success.

The form accepts optional invoice fields. Name is limited to 255 characters, purchase order to 100, and invoice data and line item fields to 500 each. Issue date and end date use calendar inputs. A legacy unparseable issue date is shown alongside the input and preserved on PATCH until a replacement date is chosen. A single searchable source picker can set or clear the document link. The form supports up to 10,000 line items and preserves input when saving fails. The register displays loading, empty, error, and result states. Preview and edit provide loading and retryable error states. On a revision conflict the user can explicitly discard their draft and reload the saved invoice.

The edit route doubles as the review screen and uses the existing revision-checked PATCH for classification. The Excluded filter supports restoring source sections. The source panel links to the original document and can open an authenticated PDF at its starting page or show extracted source text for other formats. The preview loads the invoice summary independently of its PDF and keeps the edit and download actions available while PDF loading or retrying.

Invoices opened from the [Documents section](documents.md#documents-guide-implementation) carry a `document_return` path through Back, Cancel, and Save. The editor displays the same comparisons as Documents and can acknowledge them with the revision-checked invoice API.

## Acceptance criteria

1. Users can search the register, page through results, and distinguish an empty register from an empty search.
2. Users can create an invoice with line items and edit saved values. Edit submits the loaded revision and keeps unsaved changes on a conflict.
3. Preview displays the actual server-generated PDF. Download saves a PDF from the dedicated attachment endpoint.
4. Users can cancel or confirm deletion of a single invoice or the selected page rows. Successful deletion updates the visible results.
5. The form rejects invalid values and renders submission errors without losing the draft.
6. The register shows the PO under the invoice identity when available. Wide layouts use bold column titles and align totals to the right.
7. The editor gives line items, totals and save actions a unified layout. Both dates are calendar controls and source search and selection share one control.
8. The register shows formatted money and dates, linked invoices and secondary filenames, a prominent review badge, review tabs, account counts, Enter-to-search and an overflow action menu.
9. Numeric inputs align right and the responsive editor preserves the existing data contract.
10. The register shows both parties, the linked source location, review status and currency total. Counted filters and a search result count are visible. Review opens the editor and back, cancel or save return to the same register URL. At phone widths the number and total share the first row without sideways scrolling.
11. The editor shows source evidence and a grouped, deduplicated review checklist with focusable field links that update as the draft changes. A reviewer can keep, exclude and restore an extracted section. An incomplete manual invoice remains saveable.
12. The editor leads with identity, places optional name and PO in References and retains End date. An empty invoice offers a first line and optional source link. Long drafts show item position and keep Save in reach. Mobile line items stack. Amount comparisons preserve saved values until the user chooses a correction, including when an amount is zero. Leaving a dirty form asks whether to discard.
13. The preview shows the number, parties, date, total, generated filename, and original source. The app presents its actions together and retains summary and editing when the PDF fails independently.
14. The editor and preview show a left chevron on their back links, matching the [Documents detail view](documents.md#acceptance-criteria).

## TODOs

- [x] Test AC14 in the editor and preview. Replace the back icons and rerun the frontend checks.
- [x] Test AC10 in the register search and pagination cases, AC11 in the review classification and checklist cases, AC12 in the create and draft protection cases, and AC13 in the preview success and failure cases.
- [x] Implement responsive register, editor and preview, source evidence, classification and draft protection.
- [x] Run frontend checks and relevant deployment verification.

- [x] Verify AC8 and AC9 with register and editor tests and browser checks.
- [x] Test AC1 with register search and pagination.
- [x] Test AC2 and AC5 with create, edit, conflict recovery, server field errors, and schema validation cases.
- [x] Test AC3 with PDF preview and download.
- [x] Test AC4 with individual and bulk confirmation.
- [x] Implement routes, API services, query hooks, invoice views, and form schema.
- [x] Run frontend checks and Nginx deep-link smoke checks.
- [x] Test and implement AC6 and AC7, including calendar boundaries, legacy date preservation and a searchable source picker. Run both suites and verify the register and editor in Chromium.

## Verification

- AC14 failed at the missing chevrons in the editor and preview before implementation. After replacement, all 45 tests, ESLint, TypeScript and Vite build passed. Vite reported the existing bundle size warning.
- Red. The new interactions failed on the missing supplier, unidentified source section, line range and preview heading.
- Green. All 38 frontend tests, lint and build passed. Vite reported its bundle-size warning.
- Chrome at 1,920 px and 390 px checked the redesigned section through the production Nginx image and supplied 200-page report. The register showed both parties and the page range, the source link opened extracted page 187, and the original PDF opened at page 1 beside classification. The review queue survived exclusion and restoration. The mobile register, editor and preview fit the viewport. The long editor stacked its fields, kept Save visible and paged through 28 lines. The preview retained its summary and edit action during an interrupted PDF request and recovered on retry.
- Red. The six initial route and interaction tests failed at their first expected invoice view or control.
- Green. `pnpm test` passed all 24 frontend tests. `pnpm lint` and `pnpm build` passed. Vite emitted a chunk-size warning.
- The production Compose smoke check served the frontend through Nginx on the register, create, edit, and preview deep links. The same stack served the authenticated PDFs and deletion API.
- Refinement Red. The register lacked a customer cell, the issue-date input used text, and the schema accepted an invalid calendar date.
- Refinement Green. All 33 frontend tests, lint, and build passed. Chromium verified bold 14px column headings, wider gutters, dollar-formatted totals, calendar inputs, source selection, the desktop totals panel, and mobile line-item scrolling. Vite reported a bundle-size warning.
- Hierarchy Red. The register tests exposed the raw date, row preview behavior, and missing action menu.
- Hierarchy Green. All 34 frontend tests passed, along with lint and build. Chromium verified the live account summary and review filter, overflow menu, row preview, editor width, top save action, numeric alignment, and mobile scrolling. Vite still reported a bundle-size warning.
