# Local development

The web, sync, and MCP processes load the repo-root `.env` when started with the pnpm scripts below. Copy `.env.example` and change the hostnames if you are not inside Compose.

`.env.example` points `DATABASE_URL` at `postgres:5432` and documents Redis on `6379`. Those hostnames work between Compose services. From a process on your machine, point `DATABASE_URL` and `REDIS_URL` at `localhost` and the published ports. Upstash REST credentials replace `REDIS_URL` when both are set.

`pnpm dev` does not migrate. Apply SQL yourself.

## Processes

```bash
docker compose up          # ParadeDB, Redis, RabbitMQ
pnpm install
pnpm db:migrate
pnpm db:seed               # base workspace, teams, sample projects
pnpm db:seed:demo          # optional screens; safe to repeat
pnpm dev                   # http://localhost:3000
pnpm dev:sync              # ws://localhost:1234 and ws://localhost:1234/ws
pnpm dev:mcp               # http://localhost:3001
```

Each `dev:*` script runs `pnpm build:packages` first. Health checks: `GET /api/health` on web, `GET /health` on sync and MCP.

`packages/config/with-root-env.mjs` injects the root `.env`. A bare `next dev` inside `apps/web` does not.

## What the seeds do

`packages/db/src/seed.ts` (`pnpm db:seed`) creates the base workspace data. `packages/db/src/seed-demo.ts` (`pnpm db:seed:demo`) fills initiatives, reviews, releases, the roadmap, documents, relations, and an agent inbox card. Demo rows use stable ids and are skipped when they already exist. Run the base seed first so the ENG and CLN teams exist.

## moon

`.moon/` infers a task from each `package.json` script. Script names that contain `:` use `-` in the task id, so `db:migrate` is `db-migrate`. `defaultProject` is `web`.

```bash
moon run dev
moon run sync:dev
moon run mcp:dev
moon run db:migrate
moon run :typecheck
```

moon pins Node 22.23.5 and pnpm 9.15.4. `pnpm dev` still starts only the Next.js app. Postgres and Redis stay on Compose.

## Other commands

- Rebuild packages after a type change: `pnpm build:packages`
- Embed a local knowledge index: `pnpm index:local`
- Provider registry check, after the package build: `node packages/integrations/scripts/verify-providers.mjs`
- Media thumbnail backfill: `node packages/config/with-root-env.mjs pnpm --filter web exec tsx scripts/backfill-media-thumbnails.ts`
