# k6 load tests

Plain JavaScript k6 scripts. No compile step. They hit a running local stack: Next.js on `:3000`, Hocuspocus on `:1234`, Postgres, and Redis.

## Run

```bash
LOAD_PROFILE=smoke bash tests/load/run-load.sh tests/load/full-suite.js
```

`run-load.sh` checks that k6 and node exist, that `:3000` answers and `:1234` accepts TCP, runs `tests/load/setup.mjs`, runs k6, then always runs `tests/load/cleanup.mjs`.

```bash
bash tests/load/run-load.sh tests/load/board-edits.js
bash tests/load/run-load.sh tests/load/sync-ws.js
bash tests/load/run-load.sh tests/load/webhook-burst.js
bash tests/load/run-load.sh --rabbit tests/load/webhook-burst.js
```

`--rabbit` starts a temporary `rabbitmq:3-management` container named `cline-load-rabbit` (`--tmpfs /var/lib/rabbitmq`, port 5672) and removes it on exit. The script does not restart sync. Restart `services/sync` yourself with `AMQP_URL=amqp://guest:guest@127.0.0.1:5672` if inbound webhooks should be queued instead of handled in the Next.js process.

k6 is expected at `/opt/homebrew/bin/k6` (v2.4). Setup and cleanup are Node ESM scripts. They import the built `@cline/db` and `@cline/helpers` packages (`packages/*/dist`) and load `drizzle-orm` from the db package, so run `pnpm build:packages` first if those dists are stale.

## Profiles

| `LOAD_PROFILE` | Default VUs | Shape |
| --- | --- | --- |
| `smoke` | 5 | about 30s, paced so the shared PAT stays under 120 requests/minute |
| `medium` | 50 | about 3 minutes |
| `full` | 200 | about 8 minutes: 0 → 50 → 150 → 200, scaled if `MAX_VUS` is set |

`full-suite.js` splits `MAX_VUS` about 50% board, 30% sync, 20% webhooks. Board and sync use `ramping-vus`. Webhooks use `constant-arrival-rate`.

Overrides: `MAX_VUS`, `LOAD_DURATION` (replaces the stage schedule with ramp + hold + ramp-down), `BASE_URL` (default `http://localhost:3000`), `SYNC_URL` (default `ws://localhost:1234`).

## Env and seed

`setup.mjs` is idempotent. It ensures admin user `load-test@cline.local`, a PAT named `load-test` (scopes `read`, `write`, `admin`), a session cookie, team shortcode `LOAD`, project `[load] Project`, two cycles, and three docs. It writes `tests/load/.seed.json` (gitignored). That file holds the PAT and session token. Do not commit it.

| Variable | Purpose |
| --- | --- |
| `LOAD_PAT` | `cln_pat_…` bearer for `/api/v1`. Overrides the seed. |
| `LOAD_SESSION` | `cline_session` cookie value. Used to `GET /api/realtime/token`. |
| `LOAD_WS_TOKEN` | Skip the cookie exchange and use this Hocuspocus token. |
| `TEAM_ID`, `PROJECT_ID` | Override seed ids. |
| `CYCLE_IDS`, `DOC_IDS` | Comma-separated ids. |
| `LOAD_PREFIX` | Issue/doc title prefix. Default `[load]`. |
| `LOAD_GITHUB_SECRET` or `GITHUB_WEBHOOK_SECRET` | HMAC for `POST /api/webhooks/github` (`X-Hub-Signature-256: sha256=…`). Empty skips that target. |
| `LOAD_BETTERSTACK_SECRET` or `BETTERSTACK_WEBHOOK_SECRET` | HMAC for `POST /api/webhooks/betterstack` (`X-Signature`). Empty skips it. |
| `LOAD_GENERIC_SECRET` or `LOAD_WEBHOOK_SECRET` | HMAC for `POST /api/webhooks/$LOAD_WEBHOOK_PROVIDER` (default `sentry`, header `sentry-hook-signature`). The provider must already be connected or the route returns 404. Empty skips it. |

Cleanup deletes issues whose title starts with `LOAD_PREFIX` (activity and comments cascade), Better Stack issues titled `[Incident] [load]…`, inbox rows whose delivery id starts with `load-`, webhook delivery rows whose payload contains the prefix, the load user's docs, sessions, and `load-test` PAT. The user, team, and project stay so the next setup can reuse them.

## What the scripts do

`board-edits.js` creates issues with `POST /api/v1/issues`, then patches workflow state (board move), `dueDate`, `cycleId`, and `priority`. `startDate` is sent on the issue body and applied with `PATCH /api/v1/projects/:id`, because issue rows have `dueDate` but the v1 issue schema has no `startDate`. Readers call `GET /api/v1/issues` (team, project, and cycle query params), `GET /api/v1/cycles?teamId`, and `GET /api/v1/projects?teamId`. The issues list handler forwards `teamId` and `projectId` only. `cycleId` is accepted by `listIssues` in the database package but the v1 route does not pass it through.

`sync-ws.js` opens `ws://host:1234/<docName>` the way Hocuspocus v2 does: each binary frame starts with the varstring document name `doc:<uuid>`, then an auth message (token + provider version `4.9.0`), a Yjs sync step 1, a precomputed Yjs update that inserts text into `Y.Text` `cline-plain`, and a short awareness burst. It records connect time, auth success, update round-trip (sync-status frame), and errors. Tokens come from `GET /api/realtime/token`.

`webhook-burst.js` posts signed bodies with `k6/crypto` HMAC-SHA256. A target with an empty secret is skipped and does not count as an error.

## Reading the summary

k6 prints a table from `handleSummary` and writes `tests/load/results/<scenario>-<timestamp>.json` (gitignored).

- `avg rps` is `http_reqs` rate for that `scenario` tag.
- `peak rps` is the greater of that average and a VU-scaled estimate (`vus_max * reqs per iteration / iteration time`). It is an estimate, not a one-second max bucket.
- `p50` / `p95` / `p99` are `http_req_duration` milliseconds (`med`, `p(95)`, `p(99)`). Trend stats are `avg`, `min`, `med`, `p(90)`, `p(95)`, `p(99)`, `max`.
- `errors` prefers the scenario `Rate` (`board_errors`, `sync_errors`, `webhook_errors`). Sync also prints auth success, connect time, and update RTT.
- Thresholds fail the run above 2% HTTP failures, or when p95 duration is above 1500ms. Those numbers match `next dev`, not a production build.

Smoke sleeps between board iterations so one PAT stays under `API_RATE_LIMIT` (120 requests per 60 seconds, keyed by the PAT). A full 200 VU board profile will trip 429s on that single key. That limit is in the app, not in k6.
