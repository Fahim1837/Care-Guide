# Serve the frontend from the VPS Nginx

## Goal and references

The existing Nginx container serves the Vite build, using the release from the same Git commit as the [backend image](../backend/vps-deployment.md). The previous frontend image started its own Nginx. The reference checkout at `E:/Programming/Care Guide` was unavailable.

## Routes and API contract

Nginx serves `index.html` for `/` and React Router deep links such as `/documents`. It serves built assets from `/assets/`. The [shared API client](shared-api-client.md) uses same-origin `/api/` requests for production. Existing app interactions, validation, and loading, empty, success, and error states apply.

## Acceptance criteria

1. The frontend Docker target exports `index.html` and its Vite assets for download as an artifact named for the release commit.
2. The documented Nginx configuration serves the static frontend and proxies the API through the external Docker network.

## TODOs

- [x] Export and inspect the frontend artifact for criterion 1.
- [x] Verify the frontend and API paths through Nginx for criterion 2.

## Install the frontend release

Download `care-guide-frontend-<release-sha>` from the successful GitHub Actions run that published the matching backend image. Extract the archive so the mounted directory contains `index.html` and `assets/` at its root. Serve it from a read-only bind mount in the existing Nginx container, for example `/srv/care-guide:/var/www/care-guide:ro`. If the container already has an appropriate mount, use its inside path as the `root` below.

Add these directives to the HTTPS `server` block for the app's domain. The existing Nginx container must share the external network with the app. Docker DNS resolves `care-guide-backend` again after the backend container is replaced.

```nginx
root /var/www/care-guide;
index index.html;

location / {
    try_files $uri $uri/ /index.html;
}

location /assets/ {
    try_files $uri =404;
}

location /api/ {
    client_max_body_size 205m;
    resolver 127.0.0.11 valid=10s ipv6=off;
    set $care_guide_backend http://care-guide-backend:8000;
    proxy_pass $care_guide_backend;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-Proto $scheme;
}
```

Validate the existing Nginx configuration before reloading it.

```sh
docker exec n8n-stack-nginx-1 nginx -t
docker exec n8n-stack-nginx-1 nginx -s reload
```

## Verification

`docker build -f docker/frontend.Dockerfile --target dist --output type=local,dest=<directory> .` produced `index.html` and built assets. A disposable Nginx container using the documented directives returned `200` for `/`, `/documents`, and the built JavaScript asset, `404` for a missing asset, and `401` for `/api/auth/me/` over HTTPS.
