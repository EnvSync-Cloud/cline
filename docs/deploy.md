# Deploy

Local Compose is `docker-compose.yml`. Production on Dokploy is `docker-compose.dokploy.yml` with `.env.dokploy.example`. The production file does not publish database ports and does not ship the `cline/cline` passwords from the example env. Dokploy's Traefik routes `/`, `/ws`, and `/mcp`.

## nginx

`infra/nginx/nginx.conf` listens on port 80 for the local stack.

| Path | Upstream | Notes |
| --- | --- | --- |
| `/mcp`, `/mcp/` | `mcp:3001` | MCP HTTP |
| `/ws` | `sync:1234` | WebSocket upgrade for Hocuspocus |
| `/` | `web:3000` | Next.js, including `/api` |

```bash
cp .env.example .env
docker compose up --build
```

ParadeDB is published on `5432`. Redis is on `6379` (`redis://redis:6379` inside Compose, `redis://localhost:6379` from the host). RabbitMQ is on `5672` (management UI on `15672`) when `AMQP_URL` is set. The app keeps serving when Redis is down.

## Migrations

A one-shot `migrate` service applies SQL before web, sync, and mcp start (`depends_on: service_completed_successfully`). Those processes migrate on boot only when `RUN_MIGRATIONS_ON_BOOT` is `1`, `true`, `on`, or `yes`. Production compose sets it to `false`. Local Compose sets it to `true` because that file has no migrate service.

## Checks and cron

`GET /api/health` (web), `GET /health` (sync and mcp) are the liveness checks.

`CRON_SECRET` gates `GET` and `POST /api/internal/cron/{cycles,stats,digest,repo-sync,webhooks,usage,sheets,airtable,vanta,drata}`. An empty secret rejects every call. nginx proxies `/api/internal` to the web app. The route checks the secret.

Airtable, Vanta, and Drata credentials are stored encrypted on the integration connection. They are not environment variables. `ALLOW_PRIVATE_MCP_HOSTS=1` allows MCP connectors to use private hosts in production. Development allows them unless `NODE_ENV=production`.
