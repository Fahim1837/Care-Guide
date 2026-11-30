# Private workspace layout

## Goal and references

Place the existing Documents and Invoices routes inside a shared Ledger Intake workspace. The supplied screenshot informs the green sidebar and navigation hierarchy. The completed reference project was found at `E:/Programming/Care Guilde`. It includes Customers and Suppliers and places appearance and sign-out controls in the page header. This workspace links to the existing Documents and Invoices routes and places theme settings and logout in the sidebar.

## Route and API contract

The browser router is defined in `frontend/src/lib/routes.ts`, with theme settings applied by the root route. Public authentication pages and the fallback keep their existing paths. /documents and /invoices share a private parent that looks up the account via [GET /api/auth/me/](../backend/workspace-profile.md) using the existing session token as a Bearer credential. The layout displays loading status, redirects missing or rejected sessions to /login, and keeps the sidebar visible with theme settings and logout during profile loading and non-authentication failures. It offers retry in the main pane and mounts private page content only after successful verification. Logout clears the browser token and query cache and replaces the current history entry. The theme preference persists across navigation and reloads.

## Acceptance criteria

1. Direct visits to private routes without a valid session end at sign-in.
2. An authenticated account sees active navigation, its display name and round initials, and can switch routes and collapse the desktop sidebar to icons using its header toggle. On mobile the toggle opens a drawer, which closes when a link is selected.
3. Theme Settings offers Green, Blue, Grey, and Orange from the reference project. Changing the palette recolors the workspace and persists across reloads.
4. A temporary profile failure shows a retry and renders the workspace after recovery.
5. Appearance offers Light, Dark, and System. The selected mode persists independently of the palette. Logout returns to sign-in and clears the session.
6. The main pane fills the space next to the sidebar with compact gutters and begins at the page title on desktop. There is no empty top bar or divider.
7. Document filters and invoice source selection expose keyboard-operable themed React Select controls.
8. Workspace navigation, document status changes, and both deletion dialogs use brief transitions, with motion disabled when the user prefers reduced motion.

## TODOs

- [x] Run the workspace regression tests in `frontend/src/tests/privateWorkspace.test.tsx` for criteria 1 through 4.
- [x] Implement the route tree, profile gate, and sidebar.
- [x] Run frontend checks and verify private deep links through Nginx.
- [x] Run the sidebar preference tests for criteria 3 and 5 before implementing the separate controls.
- [x] Apply the reference palettes and verify frontend tests, lint, and build.
- [x] Verify the main pane and toggle (AC2, AC6) in the workspace test.
- [x] Verify keyboard selection and dialogs (AC7, AC8) in the Documents and Invoices tests.
- [x] Check layout and motion in a browser and run frontend checks.

The layout refinement uses the local `main.jsx` and the reference stylesheet for its side rail, compact full-width content, document filter controls, and dialog motion. The sidebar continues to house account and appearance controls.

## Verification

- Red. The initial three workspace tests failed because the invoice deep link rendered without a session gate, account information, or profile error state.
- Green. `pnpm test` passed all 13 tests. `pnpm lint` and `pnpm build` passed. Vite reported a JavaScript chunk above 500 kB.
- Docker Compose and Chromium smoke. Verified both direct private routes, login, the account name and initials, desktop collapse, theme persistence, mobile drawer navigation, and logout. Nginx returned 401 for an unauthenticated profile request.

- Follow-up. The sidebar regression failed before the fix and passed afterward. All 13 frontend tests, lint, and build passed. With InvoiceHub on port 8000, Chromium signed in through Vite on port 3000 using Care Guide Django on port 8001 and verified the sidebar and account name.
- Sidebar preferences. The regression tests first failed because the palette menu and the separate Appearance control were missing. After implementation, all 16 frontend tests, lint, and build passed. Vite reported a JavaScript chunk above 500 kB.
- Layout refinement Red. The main-pane test found the empty header, and keyboard selection did not update the document search mode.
- Layout refinement Green. Frozen-lockfile installation, all 32 frontend tests, lint, and build passed. Chromium verified desktop spacing at 1690 pixels, mobile drawer navigation, keyboard dropdown selection, document status switching, delete dialog motion, and reduced motion. Vite reported a JavaScript chunk above 500 kB.

## Local development

The browser sends API requests directly to Django. See [shared API requests](shared-api-client.md) for port overrides and local sign-in setup. An unauthenticated request to Django's `/api/auth/me/` should return 401.
