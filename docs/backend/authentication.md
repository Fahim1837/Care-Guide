# Authentication API

## Goal and references

Support the [frontend authentication screens](../frontend/authentication.md) with separate login, registration, Google sign-in, and recovery ViewSets registered with DRF's `DefaultRouter`. The reference project keeps authentication under `Care Guilde/backend/documents/`. This project extends Django's `AbstractUser` and keeps authentication data and routes in its own app.

## Routes and API contract

All paths are relative to `/api/auth/`. API errors expose an `error` string for the frontend.

| Method and path | Request | Success |
| --- | --- | --- |
| POST `register/` | `first_name`, `last_name`, `email`, `password`, `confirm_password` | 202 with `message` |
| POST `verify/` | `email` and exactly one of six-digit string `code` or `link` | 200 with `message` |
| POST `resend/` | `email` | 202 with `message` |
| POST `login/` | `username` (username or email) and `password` | 200 with `token` |
| GET `demo/` | — | 200 with development-only Recruiter credentials |
| GET `google/start/` | — | Redirect to Google |
| GET `google/callback/` | Provider code and state | Redirect to `/#google-complete` or `/#google-error` |
| POST `google/complete/` | Empty object | 200 with `token` |
| POST `forgot-password/` | `email` | 200 with the same message regardless of account existence |
| GET/POST `reset-password/<uidb64>/<token>/` | Link from email, then password form | Browser reset form, then return to sign in |

## Acceptance criteria

- AC-1. Registration validates matching passwords of 8–128 characters, sends a verification code and link, and allows sign-in only after verification.
- AC-2. Verification accepts a leading-zero code or an email link in the registration browser, bounds code attempts and expiry, and rejects reuse. Resend observes a one-minute cooldown and rotates credentials.
- AC-3. Login and Google completion issue expiring bearer tokens Django can authenticate. Demo credentials work only when explicitly configured for development.
- AC-4. Recovery has a neutral response and sends a usable, single-use reset link to an active password account.
- AC-5. Google sign-in binds the callback to the initiating browser with state and PKCE, identifies accounts by Google subject, and rejects attempts to link an existing account by email alone.
- AC-6. The user, verification, and Google identity models inherit UUIDv7 primary keys and `created_at` and `updated_at` timestamps from `BaseModel`.

## TODOs

- [x] Write and run API tests for AC-1 through AC-5.
- [x] Implement serializers, UUIDv7 models, Simple JWT authentication, and router registrations.
- [x] Verify the email and Google handoffs and run backend checks.

## Local development

Run `python manage.py migrate` and `python manage.py runserver` from `backend/`, then open the frontend at the exact origin in `PUBLIC_APP_URL`. The Vite proxy sends `/api/` requests to Django. The development console email backend prints verification codes and reset links in the Django terminal. Open email verification links in the same browser and at the same frontend origin used for registration.

The UUIDv7 schema initializes in `backend/db.uuid7.sqlite3`. The previous `backend/db.sqlite3` file is preserved. Verification and recovery emails have separate text templates under `backend/authentication/templates/authentication/`.

Set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` in `.env.development` to enable Google sign-in. Register `http://localhost:3000/api/auth/google/callback/` as the redirect URI when using the configured local origin. The browser handoff uses Google’s authorization code flow with PKCE. [Google OAuth documentation](https://developers.google.com/identity/protocols/oauth2/web-server)

Set `RECRUITER_PASSWORD` for the local demo account. Login and Google completion return Simple JWT access tokens in the existing `token` response field. They expire after eight hours, and password changes invalidate them.

## Verification

The UUIDv7 and Simple JWT assertions failed against the previous implementation. After the refactor, the full Django suite passed all 14 tests, along with the system and migration checks. Tests cover email delivery with Django’s in-memory backend and verify Google’s callback, PKCE exchange parameters, and browser handoff with mocked provider responses.

All 11 frontend tests, lint, and the build passed. Live Google sign-in requires local Google OAuth credentials.
