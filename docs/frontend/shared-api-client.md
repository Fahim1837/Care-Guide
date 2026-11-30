# Shared API requests

## Goal and references

Use one typed request function for feature services and remove the Vite API proxy. The reference project at E:/Programming/Care Guide was unavailable. See the [backend contract](../backend/direct-api-development.md) and the [authentication spec](authentication.md) for the existing payloads and UI states.

## Routes and API contract

Login, registration, verification, password reset, and private workspace entry routes retain their existing form and loading, error, and success behavior. Requests use the existing /api paths. VITE_API_BASE_URL supplies the API origin. Development defaults to http://localhost:8000 and production defaults to the current origin. The browser navigates directly to the configured API origin for Google start.

## Local development

Open the app at `http://localhost:3000` and set `PUBLIC_APP_URL=http://localhost:3000` in the repository root's `.env.development`. Start Django from `backend/` with `python manage.py runserver`. Vite sends API requests to `http://localhost:8000`, which is also the value to use for `DJANGO_PUBLIC_API_URL` in `.env.development`. If `frontend/.env.development.local` defines `VITE_API_BASE_URL`, set it to the same API origin. Restart the affected dev server after changing its environment file.

Use `localhost` for both URLs so browser session cookies work across ports. When using Google sign-in locally, register the Django API URL followed by `/api/auth/google/callback/` as the OAuth redirect URI.

## Acceptance criteria

1. Public calls use the configured origin, include cookies for browser-bound flows, and omit the saved JWT.
2. Private calls send the current session JWT centrally and reject a missing session before sending a request.
3. Auth views preserve their current behavior through the shared function, including handling rejected profile credentials.

## TODOs

- [x] Run the shared request tests for AC 1 and 2 before implementation.
- [x] Route auth through the shared function and run the auth and workspace tests for AC 3.
- [x] Run frontend tests, lint, build, and the deployment smoke check.

## Verification

- Red. The two request tests showed that the Axios instance returned the full response and omitted Authorization on private calls.
- Green. `pnpm test` passed 15 tests. `pnpm lint` and `pnpm build` passed. Vite reported a JavaScript chunk above 500 kB.
- Docker. Built both images and ran an isolated Compose stack. Nginx served the login and private deep links, returned 401 for an anonymous profile call, and forwarded login and a successful Bearer-authenticated profile request.
