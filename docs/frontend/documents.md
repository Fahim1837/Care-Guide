# Documents section

## Goal and references

Manage uploaded files, inspect extraction results, and open the associated invoices from the private workspace. The reference at `E:/Programming/Care Guilde/frontend/src/main.jsx` uses an overlay for details and inline invoice edits. This workspace provides a private detail URL and links to the Invoice section for invoice preview and editing. The [Documents API](../backend/documents.md) supplies the existing contract.

The Documents register shares the responsive table used by [Invoices](../../frontend/src/invoices/Invoice.tsx). The `Care Guilde` reference also uses a native table. Here, opening a row carries the register URL to the document detail route so users can return to their results.

The provided upload panel is the entry point for browsing and dropping files. The `Care Guilde` reference opens the picker from its Browse button and limits drops to the upload panel.

The screenshot for the rounded progress request shows a square-ended bar next to the percentage. The `Care Guilde` reference shows the percentage alone in the register.

## Routes and API contract

- At `/documents`, GET /api/documents/ with q, mode (keyword or semantic), kind, status, offset and limit returns count, results, status_counts and deletable_count. Active processing includes queued files. The register polls while the account has active documents.
- Upload posts multipart fields named files to /api/documents/. The client checks 1–20 supported nonempty files, 100 MiB per file and 200 MiB per batch. The server returns 202 and worker progress appears in the register.
- At `/documents/{id}`, GET /api/documents/{id}/ returns paginated extracted invoices, comparisons, source count and recent activity. A positive source position (bounded by source count) requests label and extracted text via the same endpoint. Download uses GET /api/documents/{id}/file/. Retry uses POST /api/documents/{id}/retry/ and is available for failed uploads.
- Deleting a single inactive document sends DELETE /api/documents/{id}/. For selected page IDs or all eligible filtered records, POST /api/documents/bulk-delete/ uses ids or all, count and filters. Confirmations describe the linked invoices also removed. The server returns a job and the UI polls GET /api/document-deletions/{id}/ through completion or failure. A stale or active selection can return 409. Failed job polling offers retry and completion displays deleted, skipped and cleanup failure counts.

The register and detail show loading, empty and retryable error states. File selection is retained on upload failure. No external network service is required for local rule-based extraction.

The register, latest upload summary, and detail view use the `status` and `progress` fields to display the processing indicator.

On `/documents`, clicking the upload panel opens the native file picker. Dragging files into the browser viewport shows a page outline and highlights the upload panel. Dropping files adds them to the current selection for validation and explicit submission. The drop highlight clears when the files leave, the drag is cancelled, or the files are dropped. The picker and file selection are disabled during submission.

## Acceptance criteria

1. Users can search, filter and page the register and see queued, processing, completed and failed states.
2. Users can select and upload supported files. Invalid selections are rejected before upload and successful uploads refresh the register.
3. Detail shows extracted results, events and source text. Users can download the original and retry a failed upload.
4. Users can confirm single, selected and filtered deletion. Active documents cannot be selected. Deletion job outcomes are shown and the register refreshes.
5. The copied reference fixtures include ordinary files, a corrupt PDF, and the Cedar Logistics report book, and can be uploaded independently.
6. The populated Documents register exposes native table headers for Document, Processing, Results, Added and Actions. Clicking row content opens document details. The selection checkbox and row links and actions continue to handle their own clicks.
7. Row links display an arrow icon and have an accessible action name. The Actions menu offers Recover for failed documents and opens the document’s recovery details.
8. The Back to documents link displays a left chevron and returns to the originating register URL.
9. While a document is processing, its progress bar has a rounded track and fill, with the percentage visible and the value available to assistive technology.
10. Clicking the text, Browse files control, or any other part of the upload panel opens the file picker. The panel can also open the picker with Enter or Space, and the existing Browse files link target focuses it.
11. Dropping files anywhere in the Documents register viewport adds them to the current selection. The same validation and explicit Upload action apply to all selected files.
12. A file drag anywhere in the viewport highlights the panel and outlines the viewport. The effect persists when the pointer moves between page elements and clears on drop, exit, or cancellation. Dragging text or links leaves the upload panel idle.

## TODOs

- [x] Test AC1 with register search, pagination and status filtering.
- [x] Test AC2 with schema boundaries, validation and multipart upload.
- [x] Test AC3 with detail, source, download and retry.
- [x] Test AC4 with deletion selection and job completion.
- [x] Implement typed services, polling hooks, private routes, upload form and views.
- [x] Verify AC5 fixture checksums and exercise uploads through the stack.
- [x] Run frontend checks and Nginx smoke verification.
- [x] Test AC6 with native headers, row navigation and checkbox isolation. Rerun existing action, selection and return-focus tests.
- [x] Extract the Invoice table and apply it to both registers.
- [x] Run the full frontend suite, lint and build for the shared table.
- [x] Test AC7 with the icon-only row link and the failed document’s Recover menu item. Run the frontend checks.
- [x] Test AC8 in the filtered register round trip. Replace the back icon and rerun the frontend checks.
- [x] Test AC9 in the register with a document at 55% progress.
- [x] Round the shared document progress track and fill.
- [x] Rerun the frontend suite, lint, and build for AC9.
- [x] Test AC10 by clicking and using the keyboard to open the picker.
- [x] Test AC11 by dropping files over the register and checking selection and validation.
- [x] Test AC12 by dragging files across elements, dropping or leaving the viewport, and dragging non-file content.
- [x] Make the full upload panel interactive and handle file drops across the Documents viewport.
- [x] Run the frontend suite, lint, build, and browser verification for AC10 through AC12.

## Verification

### Document upload panel and viewport

- Red. The three focused tests failed when clicking panel text, dropping a file over the register, and dragging a file into the page. The picker stayed closed, the file was absent from the selection, and the panel stayed idle.
- Green. All 18 Documents tests and all 49 frontend tests passed. `pnpm lint` and `pnpm build` passed. Vite reported its existing bundle size warning.
- Chromium opened the native file picker from the panel on desktop and at 390 px. A browser-driven file drag over the search field and a register row highlighted the viewport and panel. The highlight cleared on viewport exit and drop. Dropping a CSV over the row appended it to the picked file and left the Upload button available.

### Rounded processing progress

- Red. The focused register test displayed 55% and found the native progress value. It failed on the missing track and fill rounding classes.
- Green. All 15 Documents tests and all 46 frontend tests passed. `pnpm lint` and `pnpm build` passed. Vite reported its existing bundle size warning.
- Headless Chromium loaded the production build at `/documents` with a mocked response at 55%. The 48 × 14 px progress bar had a rounded, clipped track, a radius rule for the fill, and the correct native value and visible label.

### Shared register table

- Red. The AC6 test failed because the register rendered a `DIV` where the test expected a `TABLE`.
- Green. The focused Documents and Invoices suites passed all 26 tests. The full frontend suite passed all 44 tests. ESLint, `tsc -b` and `vite build` passed. The commands ran directly via Node because pnpm was unavailable on PATH. Vite reported its existing bundle size warning.
- Responsive styles were compiled in the production build. Headless Chrome exited before rendering in the workspace sandbox, so browser verification remains outstanding.
- AC7 Red. The row link still displayed the Open label.
- AC7 Green. The full frontend suite passed all 45 tests. ESLint, `tsc -b` and `vite build` passed with the existing bundle size warning.
- AC8 failed at the missing chevron before implementation. After replacement, all 45 tests, ESLint, TypeScript and Vite build passed. Vite reported the existing bundle size warning.

### Documents guide implementation

Use the [design guide](../reviews/documents-design-guide.pdf) for the register and selected-source layouts and the [requirements guide](../reviews/documents-requirements-guide.pdf) for cross-file review. The earlier `Care Guilde` workspace uses a drawer and inline edits. This implementation keeps the full-page detail and editor, with navigation back to the selected source.

- F1. At `/documents`, users can browse or drop files, inspect names, sizes and individual validation errors, remove entries, then submit a valid batch. The latest batch shows each file's live progress, review or recovery link and final counts even outside the current register page.
- F2. The register fits a mobile viewport, shows search context and whole-document result counts, and leads with Review/Open. Search and paging survive navigation. Empty, filtered, loading and unavailable states provide the appropriate Browse, Clear filters or Try again action. Secondary deletion actions retain existing eligibility and confirmation rules.
- F3. At `/documents/{id}`, the default detail prioritizes a compact open result beside selected source text, with source navigation and original access. Users can classify a source or acknowledge comparison evidence, then see updated counts and state. Failed files show recovery and activity is collapsible.
- F4. Editing or previewing a result preserves the originating detail selection and register state on return. A standalone invoice keeps its Invoice register return path.

Use the [Documents API spec](../backend/documents.md#documents-guide-implementation) for live batch summaries, selected results, search evidence and comparison mutations. Classification continues to use revision-checked invoice PATCH. Preserve selection on upload failure and refresh both features after review decisions.

- [x] F1. Add component coverage of per-file intake and final batch states.
- [x] F2 and F4. Test a filtered round trip through the Invoice editor and restored row focus.
- [x] F3. Test source selection, classification and comparison actions using API boundary mocks.
- [x] Implement intake, register, detail and return navigation.
- [x] Verify frontend suite, lint, build and responsive rendering.

#### Guide verification

- Red. The file-level validation and round-trip tests failed at the missing per-file errors and register Open action.
- Green. All 43 frontend tests passed with `pnpm test`. `pnpm lint` and `pnpm build` passed. Vite reported its chunk-size warning.
- Chrome exercised the real Nginx entry routes, file upload and final batch counts, Cedar classification, PDF/Excel evidence, save-and-return, comparison acknowledgement and failed-job retry. The 390 px register and detail fit without horizontal overflow. Verified keyboard menu activation, dialog dismissal and focus restoration.
- The [design QA](../../design-qa.md) records the visual comparison. The [recorded walkthrough](../reviews/documents-walkthrough.webm) shows the desktop flow.

### Initial intake verification

- Red. The seven initial component cases failed at missing Documents views or controls.
- Green. All 32 frontend tests passed, along with `pnpm lint` and `pnpm build`. Vite emitted a chunk-size warning.
- Fixture checksums matched the originals. Both production images built. An isolated Compose stack served the register and detail deep links through Nginx and processed all eight uploads with the local Celery extraction path. Seven completed, including JPEG OCR and all 200 sources in the report. The corrupt PDF failed again on retry and was deleted with zero cleanup failures. The smoke test also checked duplicate comparison, source text and byte-for-byte original download.
