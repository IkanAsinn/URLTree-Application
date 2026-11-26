# syntax=docker/dockerfile:1

# ---- Dependencies stage --------------------------------------------------------
# Runs on the CI runner's own architecture: every dependency is pure JavaScript (no native
# addons), so node_modules is identical on amd64 and arm64 and never needs CPU emulation,
# even when the final image targets linux/arm64.
FROM --platform=$BUILDPLATFORM node:22-alpine AS deps
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund && npm cache clean --force

# ---- Runtime stage -------------------------------------------------------------
# No build step: the server and the admin UI are plain JavaScript served as-is.
FROM node:22-alpine AS final
WORKDIR /app

# NODE_ENV=production marks the session cookie Secure (the site must be served over HTTPS,
# which Dokploy/Traefik does). HOST/PORT are where the app listens inside the container;
# on Dokploy, point the domain at this port.
ENV NODE_ENV=production
ENV HOST=0.0.0.0
ENV PORT=4000

# Files stay owned by root and the app runs as the unprivileged "node" user, so the running
# process can read its code but never modify it. Nothing is written to disk at runtime:
# pages, images and stats all live in PostgreSQL.
COPY --from=deps /app/node_modules ./node_modules
COPY package.json server.js ./
COPY src ./src
COPY public ./public
COPY migrations ./migrations
COPY scripts ./scripts

USER node

# Runtime configuration, set on the Dokploy service (never baked into the image):
#   DATABASE_URL    required, e.g. postgres://user:pass@my-postgres:5432/urltree
#   TRUST_PROXY=1   behind Traefik, so login rate limiting sees real client IPs
#   ADMIN_EMAIL / ADMIN_PASSWORD   optional, create the first admin on first start
# Database migrations run automatically at startup.

EXPOSE 4000

HEALTHCHECK --interval=30s --timeout=3s --start-period=10s --retries=3 \
  CMD wget --quiet --spider http://127.0.0.1:${PORT}/healthz || exit 1

# Exec form: node is PID 1 and receives SIGTERM directly; server.js drains connections
# and closes the database pool before exiting.
CMD ["node", "server.js"]
