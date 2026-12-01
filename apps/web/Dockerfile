# TODO: Tighten this image (lockfile, production standalone output) once
# pnpm install has been run and TeachX has filled in the app.
FROM node:22-alpine
WORKDIR /app
RUN corepack enable

COPY package.json pnpm-workspace.yaml ./
COPY apps/web/package.json apps/web/package.json
COPY apps/web ./apps/web

WORKDIR /app/apps/web
# TODO: add a lockfile and switch to `pnpm install --frozen-lockfile`
RUN pnpm install

EXPOSE 3000
CMD ["pnpm", "dev", "--hostname", "0.0.0.0", "--port", "3000"]
