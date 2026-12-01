# Direct API access in development

## Goal and references

Support the [shared frontend client](../frontend/shared-api-client.md) across local ports using [django-cors-headers](https://github.com/adamchainz/django-cors-headers/blob/main/README.rst). The reference project at E:/Programming/Care Guide was unavailable.

## Routes and API contract

The existing auth methods, validation, payloads, response codes, JWT requirements, and session behavior remain as specified in the [authentication contract](authentication.md). Development allows credentialed cross-origin browser requests to /api/ from PUBLIC_APP_URL. Valid preflights receive 200 and allow Authorization and Content-Type. The Google callback and password reset email use DJANGO_PUBLIC_API_URL when configured, otherwise they use PUBLIC_APP_URL. Google and password reset completion still redirect to the frontend.

## Acceptance criteria

1. An API preflight from the development frontend allows credentials and Authorization. An unrelated origin receives no CORS permission.
2. With a separate public API origin, Google advertises a callback on that origin and the password reset email points there.

## TODOs

- [x] Run the API preflight test for AC 1 and link generation test for AC 2 before implementation.
- [x] Configure development CORS and the public API origin.
- [x] Run the backend checks and Nginx smoke check.

## Verification

- Red. The preflight returned 401 and the Google callback pointed to the frontend origin.
- Green. `python manage.py check`, `python manage.py makemigrations --check --dry-run`, and `python manage.py test` passed. The suite ran 17 tests.
- Docker. Built both images and verified deep links, anonymous profile 401, login, and an authenticated profile through Nginx.

## Google sign-in from a localhost frontend through an HTTPS API tunnel

Keep the Google callback on the configured HTTPS API hostname and let the localhost frontend complete sign-in with the same Django session. The reference checkout at `E:/Programming/Care Guide` was unavailable. The current frontend already sends credentialed requests, and Django sends `SameSite=Lax` by default.

For this setup, add `DJANGO_ALLOW_CROSS_SITE_SESSION_COOKIE=1` to `.env.development`, set `DJANGO_PUBLIC_API_URL` and the frontend's `VITE_API_BASE_URL` to the same HTTPS tunnel, and include `PUBLIC_APP_URL` in `CORS_ALLOWED_ORIGINS`. This setup requires a browser that allows the API's third-party session cookie for the frontend site.

`GET /api/auth/google/start/` returns a 302 to Google and creates a browser session. `GET /api/auth/google/callback/` validates the code, state and PKCE exchange, stores a 60-second grant in that session, and redirects to the frontend. Anonymous `POST /api/auth/google/complete/` accepts an empty JSON object, consumes the grant and returns 200 with `token`. A missing, expired or consumed grant returns 401 with `error`. Django continues to validate the same Google identity and persist users and identity links as described in the [authentication contract](authentication.md).

### Acceptance criteria

3. In development with an HTTPS public API and `DJANGO_ALLOW_CROSS_SITE_SESSION_COOKIE=1`, Google start emits a `SameSite=None; Secure; HttpOnly` session cookie. With that cookie and an allowed localhost origin, completion returns a token. A client without the session or one repeating completion receives 401.
4. The opt-in leaves the default `Lax` policy in effect when disabled, when the API uses HTTP, or when Django runs outside development.

### TODOs

- [x] Run `test_google_completes_through_an_https_tunnel` for AC-3 and `test_cross_site_session_cookie_opt_in_is_limited_to_https_development` for AC-4 in Red and Green.
- [x] Enable the cookie setting for the current development tunnel.
- [x] Run backend verification and check the live development cookie.

### Verification

- Red. Google start emitted `Lax` instead of `None`. The default-policy checks already passed.
- Green. Both focused tests passed. The mocked Google exchange issued a bearer token to the original browser session and rejected a missing session and a replay.
- `python manage.py test authentication` passed all 13 tests. `python manage.py check` and `python manage.py makemigrations --check --dry-run` passed. The full backend suite ran 50 tests, with two Celery settings failures, one Documents PostgreSQL connection error, and one skip. The Celery failures and PostgreSQL error reproduced with the cookie opt-in disabled.
- `pnpm test` passed all 45 tests. `pnpm lint` and `pnpm build` passed.
- The running frontend loaded the corrected API base URL. The live HTTPS tunnel returned Google start's 302 with the secure cross-site session cookie and a credentialed 200 CORS preflight for localhost. Completing sign-in with a real Google account remains unverified.
