# Authentication

Use the supplied Ledger Intake screenshots as the visual reference and the `Care Guilde` reference project for the existing API contract. Keep the card responsive and use smaller titles. Use `CodeBox.tsx` and `PasswordStrength.tsx` as interaction references.

## Routes and API contract

| Page | Path | Backend operation |
| --- | --- | --- |
| Sign in | `/` and `/login` | `POST /api/auth/login/` with username and password |
| Register | `/register` | `POST /api/auth/register/` with first name, last name, email, password and confirmation |
| Verify email | `/verify-email` | `POST /api/auth/verify/` with email and code, and `POST /api/auth/resend/` with email |
| Forgot password | `/forgot-password` | `POST /api/auth/forgot-password/` with email |

The [backend authentication spec](../backend/authentication.md) documents the Django endpoints for Recruiter autofill, Google sign-in, and password recovery. The recovery endpoint accepts an email and returns the same successful JSON response regardless of account existence. Display request failures and preserve input when the backend is unavailable. Only display the recovery confirmation after a successful response. The Documents and Invoices routes render public placeholders for now.

## Acceptance criteria

- AC-1. Sign in shows Google branding, the highlighted Recruiter action, text links for registration and recovery, and an accessible password visibility toggle. Empty submission displays validation errors.
- AC-2. Registration validates names, email, password length, and matching confirmation. Show password guidance as the user types. A successful registration opens verification with the registered email.
- AC-3. Verification has six visible digit slots. Typing and pasting preserve leading zeros. A six-digit code is submitted as a string. Incomplete codes show an error and resend is a separate action.
- AC-4. Recovery is reachable from sign in and validates the email before submitting. A successful request has neutral confirmation wording.
- AC-5. App mounts the router, theme, and query providers. Central route paths also cover Documents and Invoices placeholders.
- AC-6. Registration gives the name fields more room and shows a live, four-segment password meter only while the Password input has focus. Length follows the eight-character registration rule. Mixed case, numbers, and symbols are guidance.

## TODOs

- [x] Write and run failing screen tests before implementing the feature.
- [x] Add shadcn form primitives and compose the shared authentication layout.
- [x] Implement schemas, forms, six-slot OTP, password guidance, and navigation.
- [x] Wire shared HTTP/query clients, service calls, and route providers.
- [x] Add schema boundary and API interaction coverage. Run tests, lint, and build.
- [x] Check all four screens at a mobile viewport and smoke-test direct routes through Nginx.
- [x] Verify the frontend authentication API contract against the Django routes and run both authentication test suites.
- [ ] Verify authentication end to end in a browser with configured Google OAuth and live email delivery.
- [x] Add a failing registration test for the live meter in AC-6.
- [x] Adapt the supplied `PasswordStrength.tsx` and widen the registration card.
- [x] Run the frontend tests, lint, and build.
- [x] Test the focus and blur behavior and the seven/eight-character boundary, then update registration and rerun the frontend checks.

## Verification

The initial seven cases failed against the placeholder app. The final suite passed all ten tests, including screen interactions, mocked API calls, and schema boundaries. Lint and the production build passed. Chrome rendered all four authentication screens at 390 px without horizontal overflow. The frontend Docker image built successfully and Nginx returned HTTP 200 for each authentication route. GitHub Actions runs the frontend checks and the route smoke tests.

For AC-6, the new registration test first failed because the accessible meter was missing. After implementation, all 11 tests, lint, and the production build passed.

The focus and eight-character boundary assertions failed against the previous behavior. After the update, all 11 tests, lint, and the production build passed.

The Django URL resolver confirmed all eight frontend authentication API paths and HTTP methods. All eight Django authentication tests passed, covering registration, sign-in, verification and resend, Recruiter autofill, password reset, and the Google callback. All 11 frontend tests passed. The backend suite uses in-memory email and a mocked Google exchange, and the frontend suite mocks API responses.
