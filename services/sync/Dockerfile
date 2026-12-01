# TODO: Tighten this image (lockfile, production start) once TeachX fills in Hocuspocus.
FROM node:22-alpine
WORKDIR /app
RUN corepack enable

COPY package.json pnpm-workspace.yaml ./
COPY services/sync/package.json services/sync/package.json
COPY services/sync ./services/sync

WORKDIR /app/services/sync
# TODO: add a lockfile and switch to `pnpm install --frozen-lockfile`
RUN pnpm install

EXPOSE 1234
CMD ["pnpm", "dev"]
