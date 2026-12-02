# Cline

Single-org internal workspace: Linear-style issue tracking and Confluence-style collaborative docs.

This repository is a **scaffold only**. Core product logic is left as `TODO` stubs for local Grok CLI TeachX to implement against `PLAN.md`.

## Monorepo layout

```text
cline/
├── PLAN.md                 # Binding coding-agent specification
├── .moon/                  # moonrepo workspace, toolchain, and task defaults
├── apps/
│   └── web/                # Next.js App Router (Kanban UI + BlockSuite wrapper)
├── services/
│   ├── sync/               # Hocuspocus Yjs WebSocket sync server
│   └── mcp/                # MCP server (STDIO locally, HTTP at /mcp)
├── packages/
│   ├── db/                 # @cline/db — Drizzle schema + Postgres/Neon clients
│   ├── cache/              # @cline/cache — Upstash Redis cache + Pub/Sub
│   ├── config/             # @cline/config — typed env + shared constants
│   ├── integrations/       # @cline/integrations — GitHub, Better Stack, Discord, SMTP, R2, OIDC
│   ├── ui/                 # @cline/ui — Circle/shadcn tokens + primitives
│   └── helpers/            # @cline/helpers — fractional index, crypto, audit, keyboard
├── infra/
│   └── nginx/nginx.conf    # Reverse proxy routing
├── docker-compose.yml
└── .env.example
```

- `apps/web` — Next.js + TypeScript + Tailwind. Auth, uploads, webhooks, Redis, BlockSuite, and the Kanban board are stubbed.
- `services/sync` — Placeholder Node process for the Hocuspocus server. Yjs persistence, auth hooks, and Redis presence are stubbed.
- `services/mcp` — Placeholder Node process for the MCP server. STDIO + HTTP transport, API-key/IP auth, and issue/doc tools are stubbed.
- `packages/db` (`@cline/db`) — Drizzle schema stubs and pooled/unpooled Postgres/Neon client stubs. Zero `tenant_id`.
- `packages/cache` (`@cline/cache`) — Upstash Redis REST client, Pub/Sub, and cache key builders. App-local `apps/web/src/lib/redis.ts` points here; do not add a second Redis implementation.
- `packages/config` (`@cline/config`) — typed env validation and canonical workflow / visibility / RBAC constants.
- `packages/integrations` (`@cline/integrations`) — GitHub, Better Stack, Discord, SMTP, R2, and OIDC stubs.
- `packages/ui` (`@cline/ui`) — dark-mode tokens plus shadcn button, `Cmd+K` command palette, and issue-detail drawer stubs.
- `packages/helpers` (`@cline/helpers`) — fractional indexing, HMAC/invite tokens, audit event builder, and keyboard shortcut registry.

## Docker Compose + Nginx routing

Copy environment variables, then start the stack:

```bash
cp .env.example .env
docker compose up --build
```

Nginx listens on port 80 and routes:

| Path | Upstream | Notes |
|------|----------|--------|
| `/mcp`, `/mcp/` | `mcp:3001` | MCP HTTP endpoint |
| `/ws` | `sync:1234` | WebSocket upgrade headers for Hocuspocus |
| `/` | `web:3000` | Next.js app |

Postgres is exposed on `5432`. Redis is a Compose service on `6379` (`redis://redis:6379` inside the network, `redis://localhost:6379` from the host). Upstash REST credentials still override that TCP URL when they are set. The app must keep working if Redis is unavailable.

## Local development (without Docker)

```bash
pnpm install
pnpm dev:web    # Next.js on :3000
pnpm dev:sync   # sync stub on :1234
pnpm dev:mcp    # MCP stub on :3001
```

Those commands load the repo-root `.env`. Next.js on its own only reads `apps/web/.env`.

## moon

[moonrepo](https://moonrepo.dev) config is in `.moon/` and each project's `moon.yml`. Install the moon v2 CLI, then run tasks by project id (the folder name). Script names that contain `:` are inferred with `-` instead, so `db:migrate` is also `db-migrate`. `moon run db:migrate` is the alias.

`defaultProject` is `web`, so `moon run dev` and `moon run build` target the Next.js app. `moon run :build` and `moon run :typecheck` run that task in every project. A dev task builds its workspace dependencies first. moon pins Node `22.23.5` and pnpm `9.15.4` for those runs.

```bash
moon run dev            # Next.js on :3000
moon run sync:dev       # Hocuspocus on :1234
moon run mcp:dev        # MCP HTTP on :3001
moon run mcp:dev-stdio
moon run db:migrate
moon run :build
moon run :typecheck
```

`pnpm dev` still starts only the Next.js app. Postgres and Redis stay on Docker Compose.

## Operations

- `CRON_SECRET` gates `GET` and `POST /api/internal/cron/{cycles,stats,digest,repo-sync,webhooks,usage}`. An empty secret rejects every call. nginx proxies `/` (including `/api/internal`) to the web app; the route itself checks the secret. No extra nginx allow-list was added.
- `ALLOW_PRIVATE_MCP_HOSTS=1` allows MCP connectors to use private hosts in production. Development allows them unless `NODE_ENV=production`.
- GitHub linking uses `GITHUB_WEBHOOK_SECRET`, `GITHUB_APP_PUBLIC_URL`, `GITHUB_OAUTH_CLIENT_ID`, and `GITHUB_OAUTH_CLIENT_SECRET` from `.env.example`. The GitHub App created in Settings stores its own encrypted secret.
- Twemoji assets load from jsDelivr (`TWEMOJI_ASSET_BASE` in `@cline/config`). They are not vendored in this repo.
- `GOOGLE_CALENDAR_CLIENT_ID` and `GOOGLE_CALENDAR_CLIENT_SECRET` are optional.

## TODO stubs left for local Grok CLI TeachX

Do **not** treat these files as implemented. They exist so TeachX can fill in behavior against `PLAN.md`:

- `apps/web/src/app/api/auth/[...oidc]/route.ts` — OIDC SSO + SMTP invite-gated allowlist
- `apps/web/src/app/api/uploads/presign/route.ts` — Cloudflare R2 presigned uploads + Postgres object keys
- `apps/web/src/app/api/webhooks/github/route.ts` — signed GitHub PR/branch webhook
- `apps/web/src/app/api/webhooks/betterstack/route.ts` — signed Better Stack incident webhook
- `apps/web/src/lib/redis.ts` — thin pointer to `@cline/cache` (do not add a second Redis client)
- `apps/web/src/components/editor/blocksuite-wrapper.tsx` — BlockSuite React wrapper + custom R2 upload handler
- `apps/web/src/components/kanban/board.tsx` — Linear-style Kanban board shell
- `services/sync/src/index.ts` — Hocuspocus, Yjs Postgres persistence, auth hook, Redis presence
- `services/mcp/src/index.ts` — STDIO + HTTP `/mcp` server, API-key/IP auth, issue/doc tools
- `packages/db` — Drizzle Postgres/Neon clients; `users`/`sessions`/`invites`; issues/cycles/labels + fractional rank; docs/folders/Yjs snapshots/comments/public snapshots; `media_objects`; append-only `audit_logs`
- `packages/cache` — Upstash Redis REST + graceful degradation, Pub/Sub, cache key builders
- `packages/config` — typed env schema; workflow states, visibility flags, RBAC roles
- `packages/integrations` — GitHub, Better Stack, Discord, SMTP, R2, OIDC
- `packages/ui` — CSS tokens, shadcn button, command palette, issue drawer
- `packages/helpers` — fractional indexing, HMAC/invite tokens, audit event builder, keyboard registry

See `PLAN.md` for end goals, phase acceptance criteria, explicit non-goals, and the change-control rule.
