FROM node:24-trixie-slim AS build

WORKDIR /app
RUN npm install --global pnpm@10.28.2

COPY frontend/package.json frontend/pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile

COPY frontend/ ./
RUN pnpm build

FROM scratch AS dist
COPY --from=build /app/dist/ /
