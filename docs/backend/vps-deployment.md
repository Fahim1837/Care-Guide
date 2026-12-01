# Publish and deploy Care Guide

## Goal and references

Publish a backend image for Django and Celery and a static frontend archive from the same commit. The VPS supplies the `fahim-portfolio-postgres`, `fahim-portfolio-redis`, and `n8n-stack-nginx-1` containers. See the [frontend deployment spec](../frontend/vps-deployment.md) for the Nginx routes and file layout. The reference checkout at `E:/Programming/Care Guide` was unavailable. The previous release expected a reusable testing workflow and a frontend Nginx container.

## Routes and API contract

The VPS Nginx forwards `/api/` to Django on the shared Docker network. It sets the public `Host` and HTTPS scheme. Django accepts the hostname configured in `DJANGO_ALLOWED_HOSTS`. The [authentication](authentication.md), [documents](documents.md), and [invoices](invoices.md) API contracts define the methods, fields, status codes, validation, and permissions. The deployment check uses anonymous `GET /api/auth/me/`, which returns `401` when the API is reachable through HTTPS.

Compose starts Django and Celery from the same image. Django applies migrations before starting Gunicorn. The worker starts once the backend is healthy. Both load `.env.production`, reach the VPS PostgreSQL and Redis instances through the external Docker network, and mount the shared `/data` volume for uploaded documents.

## Acceptance criteria

1. A push to `master` or a manual dispatch on the default branch publishes a commit-tagged GHCR backend image and a frontend build artifact without invoking a testing workflow.
2. Production Compose declares only the backend and worker. Both use the selected backend image, and Nginx can reach `care-guide-backend:8000` on the shared network.
3. The public hostname is accepted when set through `.env.production`. Django and Celery start with the external database and broker and share persistent uploads.

## TODOs

- [x] Verify the release workflow defines both outputs and has no test dependency for criterion 1.
- [x] Resolve production Compose and verify network, image, and volume settings for criterion 2.
- [x] Verify production Django settings and locally smoke-test the external-service wiring for criterion 3.
- [ ] Verify publication from a GitHub Actions run and deployment on the VPS.

## Deploy on the VPS

Use one external Docker network for the app services, PostgreSQL, Redis, and the existing Nginx. The supplied Compose file defaults to `fahim-portfolio`. If the containers already share another network, set `CARE_GUIDE_NETWORK` to its name. Connect the existing containers to the chosen network as needed so their container names resolve there.

When the publish run succeeds, use its full commit SHA in the repository root's `.env.production`. Keep your existing secrets and fill in the database and mail settings for this app. The key names below show the release and network settings.

```dotenv
BACKEND_IMAGE=ghcr.io/fahim1837/care-guide-backend:<release-sha>
CARE_GUIDE_NETWORK=fahim-portfolio
DJANGO_ALLOWED_HOSTS=care-guide.example.com
PUBLIC_APP_URL=https://care-guide.example.com
DJANGO_PUBLIC_API_URL=https://care-guide.example.com
CORS_ALLOWED_ORIGINS=https://care-guide.example.com
GOOGLE_SCOPE="openid email profile"
DB_HOST=fahim-portfolio-postgres
DB_PORT=5432
CELERY_BROKER_URL=redis://fahim-portfolio-redis:6379/0
CELERY_TASK_DEFAULT_QUEUE=care-guide-production
```

Use the PostgreSQL database name, user, and password for this app in `DB_NAME`, `DB_USER`, and `DB_PASSWORD`. Use the authenticated Redis connection URL if the instance requires credentials. Log in to GHCR on the VPS if the package is private.

From the repository root, pull the release once and start both services from that image.

```sh
docker compose --env-file .env.production -f docker/docker-compose.yml pull backend
docker compose --env-file .env.production -f docker/docker-compose.yml up -d --no-build --wait
```

Install the matching [frontend artifact](../frontend/vps-deployment.md) into the Nginx document root. Check that the site loads and that an anonymous request to `https://care-guide.example.com/api/auth/me/` returns `401`.

## Verification

Before the change, Compose resolved a third service for frontend Nginx and the release workflow still referenced the removed testing workflow. The current workflow's YAML resolves a single publishing job with the frontend export, commit-tagged backend push, and frontend artifact upload. The backend Docker build passed locally.

`docker compose up -d --no-build --wait` brought both app services to a healthy state on an isolated Docker network with PostgreSQL and Redis stand-ins under the documented aliases. `python manage.py check` passed and `python manage.py makemigrations --check --dry-run` found no changes. The worker could read a file created by Django in the shared `/data` volume. A request to `/api/auth/me/` through Nginx over HTTPS with the configured hostname returned `401`.
