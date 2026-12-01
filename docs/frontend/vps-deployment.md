# Serve the frontend from the VPS Nginx

## Goal and references

The existing Nginx container serves Vite files built from the same Git commit as the [backend image](../backend/vps-deployment.md). GitHub Actions can build and deploy the frontend over SSH. The operator can also transfer a release manually. The reference checkout at `E:/Programming/Care Guide` was unavailable.

## Routes and API contract

Nginx serves `index.html` for `/` and React Router deep links such as `/documents`. It serves built assets from `/assets/`. The [shared API client](shared-api-client.md) uses same-origin `/api/` requests for production. Existing app interactions, validation, and loading, empty, success, and error states apply.

## Acceptance criteria

1. The frontend Docker target exports `index.html` and its Vite assets into a commit-named archive that the operator can transfer over SSH.
2. The documented Nginx configuration serves the static frontend and proxies the API through the external Docker network.
3. A frontend deployment run installs the locked dependencies on a Node 24 runner, runs `pnpm build`, and transfers the resulting `frontend/dist` over SSH.

## TODOs

- [x] Verify the frontend export and install the archive locally for criterion 1.
- [x] Verify the frontend and API paths through Nginx for criterion 2.
- [ ] Transfer the archive over SSH and verify it on the production VPS for criteria 1 and 2.
- [x] Verify the workflow build and archive source locally for criterion 3.
- [ ] Verify the GitHub Actions run against the production VPS for criterion 3.

## Deploy the frontend with GitHub Actions

`.github/workflows/deployment.yml` runs on a push to `master` or when dispatched manually. Configure the `VPS_HOST`, `VPS_USER`, `VPS_SSH_KEY`, and `VPS_KNOWN_HOSTS` secrets. The SSH user needs write access to the host directory mounted by Nginx. The workflow uses `/srv/care-guide` by default.

## Build and transfer the frontend

From the same clean checkout used to [publish the backend](../backend/vps-deployment.md#publish-from-the-release-workstation), use the `dist` target to build the site. Replace `deploy@your-vps` with your SSH login. The archive lands in that user's home directory.

```sh
release_sha=$(git rev-parse HEAD)
vps=deploy@your-vps
mkdir -p frontend/dist
release_dir=$(mktemp -d frontend/dist/release.XXXXXX)
archive="$release_dir/care-guide-frontend-$release_sha.tar.gz"
docker build --file docker/frontend.Dockerfile --target dist \
  --output "type=local,dest=$release_dir/site" . &&
  tar -C "$release_dir/site" -czf "$archive" . &&
  scp "$archive" "$vps:"
```

## Install the frontend release

After signing in to the VPS and starting the [matching backend release](../backend/vps-deployment.md#deploy-on-the-vps), install the archive in the host directory mounted by Nginx. For example, mount `/srv/care-guide:/var/www/care-guide:ro` in the existing Nginx container. Change `web_root` to your host path and run the install commands with an account that can write there. Replace `RELEASE_SHA` with the commit SHA from the image tag. Copy the assets before replacing `index.html` so the new page can load its assets as soon as it goes live.

```sh
release_sha=RELEASE_SHA
web_root=/srv/care-guide
stage=$(mktemp -d)
tar -xzf "$HOME/care-guide-frontend-$release_sha.tar.gz" -C "$stage" &&
  test -s "$stage/index.html" &&
  install -d "$web_root/assets" &&
  cp -R "$stage/assets/." "$web_root/assets/" &&
  install -m 644 "$stage/index.html" "$web_root/index.html.new" &&
  mv -f "$web_root/index.html.new" "$web_root/index.html"
```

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

`docker build --file docker/frontend.Dockerfile --target dist --output type=local,dest=<directory> .` exported the frontend. The archive install produced the same `index.html` and included the built assets. Through local Nginx over HTTPS, `/`, `/documents`, and a built JavaScript asset returned `200`, a missing asset returned `404`, and `/api/auth/me/` returned `401`.

The workflow check initially found a Docker build and a temporary archive source. After the change, it confirmed Node 24 setup, a locked pnpm install, a direct build, and `frontend/dist` as the archive source. Both workflow shell blocks passed `bash -n`.

`pnpm install --frozen-lockfile`, `pnpm test` (49 tests), `pnpm lint`, and `pnpm build` passed in a local Node 24 environment with pnpm 10.28.2. The built directory contained `index.html` and `assets/`, and the archive included `index.html`. The live GitHub Actions run and production deployment are pending.
