FROM node:22-alpine AS base
RUN apk add --no-cache libc6-compat
ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0 \
    CI=true
RUN corepack enable && corepack prepare pnpm@9.15.4 --activate
WORKDIR /app

FROM base AS build
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml .npmrc ./
COPY apps ./apps
COPY packages ./packages
COPY services ./services
COPY scripts/fix-deploy-symlinks.mjs scripts/web-entrypoint.sh ./scripts/
RUN pnpm install --frozen-lockfile
# Workspace packages are webpack externals. Build them before deploy copies dist/.
RUN pnpm --filter "web^..." build
RUN pnpm --filter web deploy --prod /deploy/web \
 && node scripts/fix-deploy-symlinks.mjs /deploy/web

# Inlined into the client bundle. Defaults match `pnpm dev:sync` on :1234/ws.
ARG NEXT_PUBLIC_APP_URL=http://localhost:3000
ARG NEXT_PUBLIC_SYNC_URL=ws://localhost:1234/ws
ARG NEXT_PUBLIC_POSTHOG_KEY=
ARG NEXT_PUBLIC_POSTHOG_HOST=https://us.i.posthog.com
ENV NEXT_PUBLIC_APP_URL=$NEXT_PUBLIC_APP_URL \
    NEXT_PUBLIC_SYNC_URL=$NEXT_PUBLIC_SYNC_URL \
    NEXT_PUBLIC_POSTHOG_KEY=$NEXT_PUBLIC_POSTHOG_KEY \
    NEXT_PUBLIC_POSTHOG_HOST=$NEXT_PUBLIC_POSTHOG_HOST
RUN pnpm --filter web build

# Standalone tracing misses pnpm-linked serverExternalPackages. Keep the
# traced server output and swap in the self-contained production node_modules.
RUN set -eu \
 && mkdir -p /runner/apps/web/.next /runner/apps/web/public /runner/apps/web/.local-uploads \
 && cp -a /app/apps/web/.next/standalone/. /runner/ \
 && rm -rf /runner/node_modules /runner/apps/web/node_modules \
 && cp -a /deploy/web/node_modules /runner/node_modules \
 && cp -a /app/apps/web/.next/static /runner/apps/web/.next/static \
 && if [ -d /app/apps/web/public ] && [ -n "$(find /app/apps/web/public -mindepth 1 -print -quit)" ]; then cp -a /app/apps/web/public/. /runner/apps/web/public/; fi \
 && cp /app/scripts/web-entrypoint.sh /runner/web-entrypoint.sh \
 && chmod +x /runner/web-entrypoint.sh

FROM node:22-alpine AS runner
RUN apk add --no-cache libc6-compat
WORKDIR /app
ENV NODE_ENV=production \
    PORT=3000 \
    HOSTNAME=0.0.0.0 \
    LOCAL_UPLOAD_DIR=/app/apps/web/.local-uploads
COPY --from=build /runner ./
EXPOSE 3000
ENTRYPOINT ["/app/web-entrypoint.sh"]
CMD ["node", "apps/web/server.js"]
