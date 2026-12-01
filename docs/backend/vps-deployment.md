# Publish and deploy Care Guide

## Goal and references

Build the Django and Celery image on a release workstation and publish it to GitHub Container Registry (GHCR). Build the frontend files from the same commit and transfer them over SSH. The operator signs in to the VPS and deploys the release with the existing Compose file. The VPS supplies the `fahim-portfolio-postgres`, `fahim-portfolio-redis`, and `n8n-stack-nginx-1` containers. The previous release used GitHub Actions for both the build and the file upload. The reference checkout at `E:/Programming/Care Guide` was unavailable. [Frontend deployment spec](../frontend/vps-deployment.md) · [GitHub Container Registry documentation](https://docs.github.com/en/packages/working-with-a-github-packages-registry/working-with-the-container-registry)

## Routes and API contract

The VPS Nginx forwards `/api/` to Django on the shared Docker network. It sets the public `Host` and HTTPS scheme. Django accepts the hostname configured in `DJANGO_ALLOWED_HOSTS`. The [authentication](authentication.md), [documents](documents.md), and [invoices](invoices.md) API contracts define the methods, fields, status codes, validation, and permissions. The deployment check uses anonymous `GET /api/auth/me/`, which returns `401` when the API is reachable through HTTPS.

Compose starts Django and Celery from the same image. Django applies migrations before starting Gunicorn. The worker starts once the backend is healthy. Both load `.env.production`, reach the VPS PostgreSQL and Redis instances through the external Docker network, and mount the shared `/data` volume for uploaded documents.

## Acceptance criteria

1. The operator can build and push `ghcr.io/fahim1837/care-guide-backend:<release-sha>` from a clean checkout. The GitHub Actions deployment workflow publishes frontend files only.
2. Production Compose declares only the backend and worker. Both use the selected backend image, and Nginx can reach `care-guide-backend:8000` on the shared network.
3. The public hostname is accepted when set through `.env.production`. Django and Celery start with the external database and broker and share persistent uploads.

## TODOs

- [x] Build the backend image locally and verify the workflow has no backend publishing step for criterion 1.
- [x] Resolve production Compose and verify network, image, and volume settings for criterion 2.
- [x] Verify production Django settings and locally smoke-test the external-service wiring for criterion 3.
- [ ] Build and publish a release, then verify the image pull and HTTPS deployment on the VPS for criteria 1–3.

## Publish from the release workstation

Use a clean checkout of the release commit and a Bash-compatible shell, such as Git Bash on Windows. Set the platform for the VPS. Use `linux/amd64` for x86-64 or `linux/arm64` for ARM64.

```sh
git status --short
release_sha=$(git rev-parse HEAD)
image="ghcr.io/fahim1837/care-guide-backend:$release_sha"
platform=linux/amd64
```

Sign in to GHCR with a personal access token (classic) with `write:packages`. Provide the token at the Docker password prompt. Build and push the image from the repository root.

```sh
docker login ghcr.io --username Fahim1837
docker build --platform "$platform" --file docker/backend.Dockerfile \
  --label org.opencontainers.image.source=https://github.com/Fahim1837/Care-Guide \
  --tag "$image" . &&
  docker push "$image"
```

Use the same checkout for the frontend release. [Build and transfer the frontend](../frontend/vps-deployment.md#build-and-transfer-the-frontend)

## Deploy on the VPS

Use one external Docker network for the app services, PostgreSQL, Redis, and the existing Nginx. The supplied Compose file defaults to `fahim-portfolio`. If the containers already share another network, set `CARE_GUIDE_NETWORK` to its name. Connect the existing containers to the chosen network as needed so their container names resolve there.

After publishing the image and uploading the frontend archive, sign in with `ssh deploy@your-vps` using your VPS login. From the deployment directory containing `docker/docker-compose.yml`, edit `.env.production` and set `BACKEND_IMAGE` to the full image tag you pushed. Keep your existing secrets and fill in the database and mail settings for this app. The key names below show the release and network settings.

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

Use the PostgreSQL database name, user, and password for this app in `DB_NAME`, `DB_USER`, and `DB_PASSWORD`. Use the authenticated Redis connection URL if the instance requires credentials. If the package is private, run `docker login ghcr.io --username YOUR_GITHUB_USERNAME` on the VPS as the user running Compose. Use a personal access token (classic) with `read:packages` and access to the package.

From the VPS deployment directory, pull the release once and start both services from that image.

```sh
docker compose --env-file .env.production -f docker/docker-compose.yml pull backend &&
  docker compose --env-file .env.production -f docker/docker-compose.yml up -d --no-build --pull never --wait
```

Install the matching frontend archive into the Nginx document root. Check that the site loads and that an anonymous request to `https://care-guide.example.com/api/auth/me/` returns `401`. [Install the frontend release](../frontend/vps-deployment.md#install-the-frontend-release)

## Verification

The former combined release workflow published a backend image. The current workflow deploys the frontend over SSH. The documented `docker build` command built the Linux backend image with a local test tag. `docker compose config` resolved the same image for Django and Celery.

`docker compose up -d --no-build --pull never --wait` brought Django and Celery to a healthy state on an isolated network with PostgreSQL and Redis. The worker read a file that Django wrote to `/data`. Nginx returned `401` through HTTPS at `/api/auth/me/`.

`python manage.py check` and `python manage.py makemigrations --check --dry-run` passed. `python manage.py test` ran 50 tests and reported two Celery configuration assertion failures, nine errors from missing document fixtures, and a closed database connection in a document API test. Live GHCR publication and the production VPS deployment are pending.
