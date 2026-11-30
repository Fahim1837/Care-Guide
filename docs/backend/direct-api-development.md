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
