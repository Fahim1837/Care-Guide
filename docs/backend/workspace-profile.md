# Workspace profile

## Goal and references

Provide the [private workspace](../frontend/private-workspace.md) with the identity associated with the existing access token. The completed reference project was found at `E:/Programming/Care Guilde`. Its sidebar has no account name, so the new workspace needs a profile read.

## Routes and API contract

GET /api/auth/me/ accepts no payload and requires an existing JWT Bearer access token. An authenticated active account receives 200 with a display_name string containing its full name or username, with Cache-Control set to no-store. Missing, invalid, and expired tokens receive 401. The endpoint reads the authenticated user and has no database writes or jobs.

## Acceptance criteria

1. A valid token returns the current user's display name, with a username fallback, and the response is not cacheable.
2. Missing or invalid credentials receive 401.

## TODOs

- [x] Run `test_workspace_profile_requires_token_and_returns_account_name` for criteria 1 and 2 in Red.
- [x] Register and implement the authenticated profile action and serializer.
- [x] Run backend verification.

## Verification

- Red. The profile route stub returned 501 for an authenticated request where the test expected 200.
- Green. `python manage.py check`, `python manage.py makemigrations --check --dry-run`, and `python manage.py test` passed. All 15 tests passed and no migrations were required.
- Docker Compose smoke. Confirmed the unauthenticated 401 and an authenticated profile read through Nginx during browser sign-in.
