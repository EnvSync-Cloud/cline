# Cline

Single-org internal workspace: Linear-style issue tracking and Confluence-style collaborative docs.

## Monorepo layout

```text
cline/
├── apps/
│   └── web/                 # Next.js App Router (package name `web`)
├── services/
│   ├── sync/                # @cline/sync — Hocuspocus Yjs server
│   └── mcp/                 # @cline/mcp — MCP server (STDIO and HTTP)
├── packages/
│   ├── config/              # @cline/config — typed env, constants, OpenAPI
│   ├── helpers/             # @cline/helpers — indexing, crypto, audit, keyboard
│   ├── db/                  # @cline/db — Drizzle schema, queries, jobs, migrations
│   ├── cache/               # @cline/cache — Redis cache and Pub/Sub
│   ├── integrations/        # @cline/integrations — GitHub, providers, webhooks, mail
│   └── ui/                  # @cline/ui — tokens and shared components (source-only)
├── tests/
│   ├── e2e/                 # Playwright
│   └── load/                # k6
├── infra/nginx/nginx.conf
├── docker-compose.yml       # Local ParadeDB, Redis, RabbitMQ, web, sync, mcp, nginx
├── docker-compose.dokploy.yml  # Production Compose for Dokploy / Traefik
├── .env.dokploy.example
├── .moon/
└── .github/workflows/ci.yml
```

`pnpm-workspace.yaml` includes `apps/*`, `services/*`, and `packages/*`.

### apps/web

Next.js app for the board, issues, documents, settings, auth, uploads, and public pages. Server actions are in `apps/web/src/lib/actions/`.

- `planning.ts` — projects, initiatives, views, workflows, releases, cycles, deploy scripts, and the public roadmap.
- `inbox-sync.ts` — inbox, announcements, GitHub login and repos, Discord project webhooks, automations, and release tags.

### services/sync

Hocuspocus on port 1234. Startup calls `installInboxSync()` and `installAgentHooks()` from `@cline/integrations`, then serves Yjs persistence and optional Redis presence.

### services/mcp

STDIO for local clients, HTTP on port 3001. nginx exposes it at `/mcp`. `src/index.ts` registers issues, teams, and documents, then the modules below. File names are internal. MCP tool names (`list_issues`, `delegate_issue`, and the rest) stay as published.

| Module | Registrar | What it registers |
| --- | --- | --- |
| `issue-tools.ts` | `registerIssueTools` | Activity, comments, relations, labels, estimates, templates, time tracking |
| `planning-tools.ts` | `registerPlanningTools` | Projects, initiatives, views, workflows, releases, cycles, deploys, roadmap |
| `inbox-sync-tools.ts` | `registerInboxSyncTools` | Inbox, announcements, GitHub, Discord project webhooks, pulse, reviews, automations |
| `integration-tools.ts` | `registerIntegrationTools` | Provider catalog, connect, test, Airtable, Vanta, and Drata sync |
| `preferences-tools.ts` | `registerPreferenceTools` | Preferences, notification settings, profile, custom emoji |
| `security-tools.ts` | `registerSecurityTools` | Passkeys, API keys, sessions, MCP connectors, media |
| `agent-platform-tools.ts` | `registerAgentPlatformTools` | Issue delegation, OAuth apps, agent webhook queue |
| `usage-export-tools.ts` | `registerUsageExportTools` | Usage, workspace export, Jira and Linear import |
| `analytics-tools.ts` | `registerAnalyticsTools` | PostHog status and HogQL |
| `observability-tools.ts` | `registerObservabilityTools` | OpenTelemetry query and the release tree |
| `agent-tools.ts` | `registerAgentTools` | Agent workspace snapshot |

`scopes.ts` enforces read, write, admin, connector, and media scopes. Auth accepts `MCP_API_KEY`, personal API keys, and OAuth access tokens.

### packages/integrations

GitHub (app, OAuth, personal token, repo sync), Discord, Slack, SMTP, R2, OIDC, WebAuthn, calendar, Better Stack, PostHog, and the provider registry under `src/providers/` (Notion, Figma, GitLab, Google Sheets, Sentry, Datadog, incident.io, Sumo Logic, Zendesk, Trigger.dev, Airtable, Vanta, Drata, and the others checked by `scripts/verify-providers.mjs`).

- `installInboxSync()` in `src/inbox-sync.ts` wires notification delivery, GitHub repo sync, and Discord project-event hooks.
- `installAgentHooks()` in `src/webhooks.ts` wires agent delegate, mention, and comment hooks.
- Importing `@cline/integrations` runs both, plus `installIntegrationOutbound()`.

Importers live in `src/importers/`. Webhook signing and the AMQP worker live in `src/webhooks.ts` and `src/rabbitmq.ts`.

## Scripts

```bash
pnpm install
pnpm build:packages    # @cline/config, helpers, db, cache, integrations
pnpm dev               # Next.js on :3000 (same as pnpm dev:web)
pnpm dev:sync          # Hocuspocus on :1234
pnpm dev:mcp           # MCP HTTP on :3001
pnpm typecheck
pnpm lint
pnpm db:migrate
pnpm db:seed
pnpm db:seed:demo
pnpm test:unit         # node:test in packages/*/src and apps/web/src
pnpm test:e2e          # Playwright (tests/e2e/specs)
pnpm test              # unit, then e2e
```

`dev:web`, `dev:sync`, and `dev:mcp` build workspace packages first and load the repo-root `.env` through `packages/config/with-root-env.mjs`. A bare `next dev` only reads `apps/web/.env`.

Other scripts:

- Media thumbnail backfill (supports `--dry-run`): `node packages/config/with-root-env.mjs pnpm --filter web exec tsx scripts/backfill-media-thumbnails.ts`
- Provider registry check, after `pnpm build:packages`: `node packages/integrations/scripts/verify-providers.mjs`
- k6 load tests: `tests/load/README.md`

## CI and E2E

`.github/workflows/ci.yml` runs on pushes to `main` and `overnight/**`, on pull requests, and on `workflow_dispatch`.

- **checks** (ubuntu-latest): `pnpm install --frozen-lockfile`, `pnpm build:packages`, `pnpm typecheck`, `pnpm test:unit`.
- **e2e** (ubuntu-24.04, after checks): ParadeDB and Redis service containers, then `pnpm build:packages`, `pnpm db:migrate`, `node tests/e2e/support/ci-prepare.mjs`, `pnpm db:seed`, `pnpm db:seed:demo`, `pnpm --filter web build`, Playwright Chromium, and `pnpm test:e2e`.

Local Playwright uses `tests/e2e/specs`, a stored auth state, and `E2E_BASE_URL` (default `http://localhost:3000`). Set `E2E_START_SERVER=1` to boot the app from `E2E_SERVER_COMMAND` (default `pnpm --filter web start`). CI does that against the production build. With a dev server already on `:3000`, leave `E2E_START_SERVER` unset.

## Docker Compose + nginx

```bash
cp .env.example .env
docker compose up --build
```

nginx listens on port 80.

| Path | Upstream | Notes |
| --- | --- | --- |
| `/mcp`, `/mcp/` | `mcp:3001` | MCP HTTP |
| `/ws` | `sync:1234` | WebSocket upgrade for Hocuspocus |
| `/` | `web:3000` | Next.js, including `/api` |

ParadeDB is published on `5432`. Redis is on `6379` (`redis://redis:6379` inside Compose, `redis://localhost:6379` from the host). Upstash REST credentials override that TCP URL when they are set. The app keeps working when Redis is down. RabbitMQ is on `5672` (management UI on `15672`) for the webhook bus when `AMQP_URL` is set.

Production deploys use `docker-compose.dokploy.yml` with `.env.dokploy.example`. That file does not publish database ports, does not ship `cline/cline` passwords, and lets Dokploy's Traefik route `/`, `/ws`, and `/mcp`. `GET /api/health` (web), `GET /health` (sync and mcp) are the liveness checks. A one-shot `migrate` service applies SQL before web, sync, and mcp start (`depends_on: service_completed_successfully`). Those processes migrate on boot only when `RUN_MIGRATIONS_ON_BOOT` is set. Production compose sets it to `false`. Local Compose sets it to `true` because that file has no migrate service. `pnpm dev` does not migrate; run `pnpm db:migrate`.

## moon

[moonrepo](https://moonrepo.dev) config is in `.moon/`. The JavaScript toolchain infers a task from each `package.json` script. Script names that contain `:` use `-` in the task id, so `db:migrate` is `db-migrate`. `packages/db/moon.yml` also defines `migrate` as an alias. `defaultProject` is `web`, so `moon run dev` and `moon run build` target the Next.js app. `moon run :build` and `moon run :typecheck` run that task in every project. moon pins Node `22.23.5` and pnpm `9.15.4`.

```bash
moon run dev
moon run sync:dev
moon run mcp:dev
moon run mcp:dev-stdio
moon run db:migrate
moon run :build
moon run :typecheck
```

`pnpm dev` still starts only the Next.js app. Postgres and Redis stay on Docker Compose.

## Operations

- `CRON_SECRET` gates `GET` and `POST /api/internal/cron/{cycles,stats,digest,repo-sync,webhooks,usage,sheets,airtable,vanta,drata}`. An empty secret rejects every call. nginx proxies `/` (including `/api/internal`) to the web app; the route itself checks the secret.
- Airtable, Vanta, and Drata credentials are stored encrypted on the integration connection. They are not environment variables.
- `ALLOW_PRIVATE_MCP_HOSTS=1` allows MCP connectors to use private hosts in production. Development allows them unless `NODE_ENV=production`.
- GitHub linking uses `GITHUB_WEBHOOK_SECRET`, `GITHUB_APP_PUBLIC_URL`, `GITHUB_OAUTH_CLIENT_ID`, and `GITHUB_OAUTH_CLIENT_SECRET` from `.env.example`. The GitHub App created in Settings stores its own encrypted secret.
- Twemoji assets load from jsDelivr (`TWEMOJI_ASSET_BASE` in `@cline/config`). They are not vendored in this repo.
- `GOOGLE_CALENDAR_CLIENT_ID` and `GOOGLE_CALENDAR_CLIENT_SECRET` are optional.
- OpenTelemetry trace query has no env var. Admins set the base URL and optional auth header in Settings → Integrations → OpenTelemetry. The header is encrypted in `workspace_settings`. Private trace hosts follow `ALLOW_PRIVATE_MCP_HOSTS`.

See `PLAN.md` for end goals, acceptance criteria, explicit non-goals, and the change-control rule.
