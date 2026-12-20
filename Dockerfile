# syntax=docker/dockerfile:1.7
#
# Two images, built from this file:
#
#   runtime  (default)  the API and the worker: same code, different command
#                         API:     node --enable-source-maps dist/main.js
#                                  (also serves the web dashboard at /dashboard)
#                         worker:  node --enable-source-maps dist/worker.js
#   migrate             applies database migrations (prisma migrate deploy), then exits
#
# Both run on Google's distroless image (no shell, no package manager, a
# non-root user) with the Node.js binary from the official image, so Node
# security releases arrive as soon as the official image has them.
#
# Build:  docker build -t notifyhub .
#         docker build --target migrate -t notifyhub-migrate .
# Published as iman04/notifyhub and iman04/notifyhub-migrate (Docker Hub)
# and ghcr.io/imanali2237/notifyhub[-migrate]; see docs/self-hosting.md.

# Base images are pinned by digest so every build is reproducible; Dependabot
# proposes updates. Both are Debian 12, so the Node binary and native modules
# from the build stages run unchanged on the distroless image.

# ── Build stages (not shipped) ───────────────────────────────────────────────

FROM node:24-bookworm-slim@sha256:115c0283a4266dd3efe6c0cd3841738842d8fd66fb8b4fd2eebbaee2ff7d27b8 AS base
WORKDIR /app
ENV npm_config_audit=false \
    npm_config_fund=false \
    npm_config_update_notifier=false

# All dependencies, including dev (TypeScript, the Prisma CLI).
FROM base AS deps
# `prisma generate` (npm ci's postinstall) needs OpenSSL, which the slim image lacks.
RUN apt-get update -y \
  && apt-get install -y --no-install-recommends openssl \
  && rm -rf /var/lib/apt/lists/*
COPY package.json package-lock.json prisma.config.ts ./
COPY prisma ./prisma
# `prisma generate` only needs DATABASE_URL to be set, not reachable.
RUN --mount=type=cache,target=/root/.npm \
    DATABASE_URL=postgresql://build:build@localhost:5432/build npm ci

# Compile TypeScript → dist/.
FROM deps AS build
COPY tsconfig.json tsconfig.build.json nest-cli.json ./
COPY src ./src
RUN npm run build

# The web dashboard (dashboard/): static files, served by the API at /dashboard.
FROM base AS dashboard-build
WORKDIR /dashboard
COPY dashboard/package.json dashboard/package-lock.json ./
RUN --mount=type=cache,target=/root/.npm \
    npm ci
COPY dashboard ./
RUN npm run build

# Production dependencies only, then everything the app never loads removed.
FROM base AS prod-deps
COPY package.json package-lock.json ./
# --ignore-scripts: the Prisma client is already compiled into dist/, and
# argon2 ships prebuilt binaries. --omit=optional also drops the Prisma CLI
# and TypeScript, which npm counts as optional peers of @prisma/client.
RUN --mount=type=cache,target=/root/.npm \
    npm ci --omit=dev --omit=optional --ignore-scripts
# - source maps, type definitions, TypeScript sources and docs of dependencies
#   (license files stay)
# - Prisma's query engines for the databases NotifyHub doesn't use: only
#   PostgreSQL is ever loaded
RUN find node_modules -type f \( \
      -name '*.map' -o -name '*.ts' -o -name '*.mts' -o -name '*.cts' \
      -o \( -iname '*.md' -a ! -iname 'license*' \) \
    \) -delete \
  && rm -rf node_modules/@types \
  && find node_modules/@prisma/client/runtime -type f \
       \( -name '*sqlserver*' -o -name '*cockroachdb*' -o -name '*mysql*' -o -name '*sqlite*' \) -delete

# The Prisma CLI alone, for the migrate image (docker/migrate/package.json).
FROM base AS migrate-deps
# OpenSSL lets @prisma/engines pick the schema engine for OpenSSL 3, which the
# distroless image has.
RUN apt-get update -y \
  && apt-get install -y --no-install-recommends openssl \
  && rm -rf /var/lib/apt/lists/*
COPY docker/migrate/package.json docker/migrate/package-lock.json ./
# Install scripts stay on: @prisma/engines downloads the schema engine here.
# It's copied to a fixed path (the file name differs per CPU architecture).
# Prisma Studio, `prisma dev` and their embedded Postgres are removed:
# `migrate deploy` never loads them.
RUN --mount=type=cache,target=/root/.npm \
    npm ci --omit=dev \
  && cp node_modules/@prisma/engines/schema-engine-* /app/schema-engine \
  && rm -f node_modules/@prisma/engines/schema-engine-* \
  && rm -rf node_modules/@electric-sql node_modules/react-dom \
       node_modules/react node_modules/elkjs \
  && find node_modules -type f \( -name '*.map' -o -name '*.d.ts' -o -name '*.d.mts' \
       -o \( -iname '*.md' -a ! -iname 'license*' \) \) -delete

# ── Shipped images ──────────────────────────────────────────────────────────

FROM gcr.io/distroless/cc-debian12:nonroot@sha256:9dac0a79194e45a7da0158a9c6da57b217585af0786db3845d1f0ec1a0dd182f AS node-runtime
COPY --link --from=base /usr/local/bin/node /usr/local/bin/node
WORKDIR /app
ENV NODE_ENV=production \
    PATH=/usr/local/bin:/usr/bin:/bin
LABEL org.opencontainers.image.source="https://github.com/imanali2237/notifyhub" \
      org.opencontainers.image.licenses="MIT" \
      org.opencontainers.image.vendor="NotifyHub"
# distroless :nonroot runs as uid 65532. Files are owned by root and read-only.
USER nonroot

# Applies database migrations, then exits.
FROM node-runtime AS migrate
LABEL org.opencontainers.image.title="NotifyHub migrate" \
      org.opencontainers.image.description="Applies NotifyHub's database migrations (prisma migrate deploy), then exits."
# Prisma's anonymous usage check and update notice: off.
ENV CHECKPOINT_DISABLE=1 \
    PRISMA_HIDE_UPDATE_MESSAGE=1 \
    PRISMA_SCHEMA_ENGINE_BINARY=/app/schema-engine
COPY --link --from=migrate-deps /app/node_modules ./node_modules
COPY --link --from=migrate-deps /app/schema-engine ./schema-engine
COPY --link prisma.config.ts ./
COPY --link prisma ./prisma
ENTRYPOINT []
CMD ["node", "node_modules/prisma/build/index.js", "migrate", "deploy"]

# The API and the worker (last stage, so it's the default target).
FROM node-runtime AS runtime
LABEL org.opencontainers.image.title="NotifyHub" \
      org.opencontainers.image.description="Self-hosted email and in-app notifications: the API (default) and the worker (node dist/worker.js)."
COPY --link --from=prod-deps /app/node_modules ./node_modules
COPY --link --from=build /app/dist ./dist
COPY --link --from=dashboard-build /dashboard/dist ./dashboard/dist
COPY --link package.json ./
EXPOSE 3000
# Healthy when the API answers /health (Postgres, Mongo and Redis are up).
HEALTHCHECK --interval=15s --timeout=5s --start-period=20s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]
ENTRYPOINT []
CMD ["node", "--enable-source-maps", "dist/main.js"]
