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
COPY scripts/fix-deploy-symlinks.mjs ./scripts/fix-deploy-symlinks.mjs
RUN pnpm install --frozen-lockfile
RUN pnpm --filter "@cline/sync..." build \
 && pnpm --filter @cline/sync deploy --prod /out \
 && node scripts/fix-deploy-symlinks.mjs /out

FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /out ./
EXPOSE 1234
CMD ["node", "dist/index.js"]
