# Build from the monorepo root:
#   docker compose build web
#
# Vite needs the workspace UI/contracts packages, so the build context is the
# monorepo root even though the final image only contains static output.
FROM oven/bun:1.4.2 AS builder
WORKDIR /app
ENV NODE_ENV=development

COPY package.json bun.lock bunfig.toml turbo.json ./
COPY apps/web/package.json apps/web/
COPY apps/server/package.json apps/server/
COPY packages/auth/package.json packages/auth/
COPY packages/config/package.json packages/config/
COPY packages/contracts/package.json packages/contracts/
COPY packages/db/package.json packages/db/
COPY packages/ui/package.json packages/ui/

RUN bun install --frozen-lockfile --ignore-scripts

COPY apps/web apps/web
COPY packages/config packages/config
COPY packages/contracts packages/contracts
COPY packages/ui packages/ui

# Public build-time configuration: baked into the static bundle.
ARG VITE_SERVER_URL=http://localhost:3002
ENV VITE_SERVER_URL=${VITE_SERVER_URL}

RUN bunx varlock codegen --path ./apps/web/ \
 && cd /app/apps/web && bun run build

FROM nginx:alpine AS runner
COPY --from=builder /app/apps/web/dist /usr/share/nginx/html
COPY apps/web/nginx.conf /etc/nginx/conf.d/default.conf
EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
