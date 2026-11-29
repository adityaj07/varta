# Build from the monorepo root:
#   docker compose build server
#
# The builder intentionally receives the whole workspace manifests because
# workspace packages are symlinked and resolved through the monorepo.
FROM oven/bun:1.4.2 AS prod-deps
WORKDIR /app
COPY package.json bun.lock bunfig.toml ./
COPY apps/server/package.json apps/server/
COPY apps/web/package.json apps/web/
COPY packages/auth/package.json packages/auth/
COPY packages/config/package.json packages/config/
COPY packages/contracts/package.json packages/contracts/
COPY packages/db/package.json packages/db/
COPY packages/ui/package.json packages/ui/
RUN bun install --frozen-lockfile --production --ignore-scripts --filter server

FROM oven/bun:1.4.2 AS builder
WORKDIR /app
ENV NODE_ENV=development

COPY package.json bun.lock bunfig.toml turbo.json ./
COPY apps/server/package.json apps/server/
COPY apps/web/package.json apps/web/
COPY packages/auth/package.json packages/auth/
COPY packages/config/package.json packages/config/
COPY packages/contracts/package.json packages/contracts/
COPY packages/db/package.json packages/db/
COPY packages/ui/package.json packages/ui/

# Ignore lifecycle scripts here; env generation is explicit below.
RUN bun install --frozen-lockfile --ignore-scripts

COPY apps/server apps/server
COPY packages/auth packages/auth
COPY packages/config packages/config
COPY packages/contracts packages/contracts
COPY packages/db packages/db

# Build-only placeholders. They are not production secrets and are not
# embedded into the generated runtime env proxy.
ENV BETTER_AUTH_SECRET=build-only-placeholder-secret-that-is-32-chars \
    BETTER_AUTH_URL=http://localhost:3002 \
    CORS_ORIGIN=http://localhost:3002 \
    DATABASE_URL=postgresql://placeholder:placeholder@postgres:5432/varta

RUN bunx varlock codegen --path ./apps/server/ \
 && bunx varlock codegen --path ./packages/db/ \
 && cd packages/db && bun run db:generate \
 && cd /app/apps/server && bun run build

FROM node:26-slim AS runner
WORKDIR /app
ENV NODE_ENV=production

# Bun's workspace layout links app dependencies into the root store.
COPY --from=prod-deps /app/node_modules ./node_modules
COPY --from=prod-deps /app/apps/server/node_modules ./apps/server/node_modules
COPY --from=builder /app/apps/server/package.json ./apps/server/package.json
COPY --from=builder /app/apps/server/.env.schema ./apps/server/.env.schema
COPY --from=builder /app/apps/server/dist ./apps/server/dist

WORKDIR /app/apps/server
USER node
EXPOSE 3000

CMD ["node", "dist/index.mjs"]
