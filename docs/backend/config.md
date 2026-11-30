# Backend configuration

## Goal and references

Use `E:/Programming/Care Guilde/backend/invoicehub` as the reference for API routing and Celery setup. This project uses the `config` package and separate feature apps. Keep its existing SQLite, Django admin, and production settings. Feature endpoints and authentication backends belong to their feature specs.

## Routes and API contract

`GET /` is a public liveness check on the Django server. It returns HTTP 200 with `{"status": "ok"}`.

New DRF views require authentication by default and return JSON. Views with public contracts declare their permissions explicitly.

The root URL configuration mounts feature URL modules at `/api/auth/`, `/api/documents/`, and `/api/invoices/`. Add actual endpoints to those modules with explicit Django paths. Password validation belongs to the authentication serializers.

## Development environment

Django reads the repository-root `.env.development` when running locally. Use unquoted `KEY=value` entries. Process environment variables override the file. Configure the Django secret key, debug mode, allowed hosts, console email backend, and the Celery broker URL there.

## Acceptance criteria

- AC-1. An anonymous client can read the JSON liveness response at `/`.
- AC-2. Django loads DRF and the authentication, documents, and invoice apps. DRF defaults to authenticated access and JSON responses.
- AC-3. The Celery application is available via `celery -A config`, discovers app tasks, and reads `CELERY_BROKER_URL`.
- AC-4. The three feature URL modules are mounted, and Django password validators are disabled.

## TODOs

- [x] Write and run tests for AC-1 through AC-4.
- [x] Configure DRF and register the apps.
- [x] Add the Celery bootstrap and broker settings.
- [x] Load local settings from `.env.development`, add the health check, mount the feature URLs, and remove Django password validators.
- [x] Run the backend checks.

## Verification

- Red exposed the missing app registrations, DRF defaults, Celery bootstrap, and health route.
- `python manage.py check`, `python manage.py makemigrations --check --dry-run`, and `python manage.py test` passed. Django ran six tests.
- `python -m celery -A config report` loaded the development Redis transport.
