# Cline

Single-org internal workspace: Linear-style issue tracking and Confluence-style collaborative docs.

This repository is a **scaffold only**. Core product logic is left as `TODO` stubs for local Grok CLI TeachX to implement against `PLAN.md`.

## Monorepo layout

```text
cline/
├── PLAN.md                 # Binding coding-agent specification
├── apps/
│   └── web/                # Next.js App Router (Kanban UI + BlockSuite wrapper)
├── services/
│   ├── sync/               # Hocuspocus Yjs WebSocket sync server
│   └── mcp/                # MCP server (STDIO locally, HTTP at /mcp)
├── infra/
│   └── nginx/nginx.conf    # Reverse proxy routing
├── docker-compose.yml
└── .env.example
```

- `apps/web` — Next.js + TypeScript + Tailwind. Auth, uploads, webhooks, Redis, BlockSuite, and the Kanban board are stubbed.
- `services/sync` — Placeholder Node process for the Hocuspocus server. Yjs persistence, auth hooks, and Redis presence are stubbed.
- `services/mcp` — Placeholder Node process for the MCP server. STDIO + HTTP transport, API-key/IP auth, and issue/doc tools are stubbed.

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

Postgres is exposed on `5432` for local development. Redis is **not** a Compose service — use Upstash Redis (cloud-hosted). The app must keep working if Redis is unavailable.

## Local development (without Docker)

```bash
pnpm install
pnpm dev:web    # Next.js on :3000
pnpm dev:sync   # sync stub on :1234
pnpm dev:mcp    # MCP stub on :3001
```

## TODO stubs left for local Grok CLI TeachX

Do **not** treat these files as implemented. They exist so TeachX can fill in behavior against `PLAN.md`:

- `apps/web/src/app/api/auth/[...oidc]/route.ts` — OIDC SSO + SMTP invite-gated allowlist
- `apps/web/src/app/api/uploads/presign/route.ts` — Cloudflare R2 presigned uploads + Postgres object keys
- `apps/web/src/app/api/webhooks/github/route.ts` — signed GitHub PR/branch webhook
- `apps/web/src/app/api/webhooks/betterstack/route.ts` — signed Better Stack incident webhook
- `apps/web/src/lib/redis.ts` — Upstash Redis cache + Pub/Sub with graceful degradation
- `apps/web/src/components/editor/blocksuite-wrapper.tsx` — BlockSuite React wrapper + custom R2 upload handler
- `apps/web/src/components/kanban/board.tsx` — Linear-style Kanban board shell
- `services/sync/src/index.ts` — Hocuspocus, Yjs Postgres persistence, auth hook, Redis presence
- `services/mcp/src/index.ts` — STDIO + HTTP `/mcp` server, API-key/IP auth, issue/doc tools

See `PLAN.md` for end goals, phase acceptance criteria, explicit non-goals, and the change-control rule.
