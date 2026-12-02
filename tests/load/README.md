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
| `smoke` | 5 | about 30s, no shared-PAT pacing |
| `medium` | 50 | about 3 minutes, 0.5–1.5s think time |
| `full` | 200 | about 8 minutes: 0 → 50 → 150 → 200, scaled if `MAX_VUS` is set, 0.5–1.5s think time |

`full-suite.js` splits `MAX_VUS` about 50% board, 30% sync, 20% webhooks. Board and sync use `ramping-vus`. Webhooks use `constant-arrival-rate`.

Overrides: `MAX_VUS`, `LOAD_DURATION` (replaces the stage schedule with ramp + hold + ramp-down), `BASE_URL` (default `http://localhost:3000`), `SYNC_URL` (default `ws://localhost:1234`).

## Env and seed

`setup.mjs` is idempotent. It ensures admin user `load-test@cline.local`, a session cookie, team shortcode `LOAD`, project `[load] Project`, two cycles, and three docs. It mints `LOAD_PAT_COUNT` personal API keys (default 200, names `load-test-0` …, scopes `read` and `write`) owned by that user. It also connects one free provider whose webhook is `hmac-sha256` or `token` and whose handler stays in-process (Figma first: a local passcode check, no vendor HTTP). It skips a provider that is already connected. The plaintext webhook secret is only in `tests/load/.seed.json` (gitignored, mode 0600). The database stores it with `encryptSecret`. Do not commit that file.

| Variable | Purpose |
| --- | --- |
| `LOAD_PAT` | One `cln_pat_…` bearer. Overrides the seed pool. |
| `LOAD_PAT_COUNT` | How many PATs setup creates. Default 200. |
| `LOAD_SESSION` | `cline_session` cookie value. Used to `GET /api/realtime/token`. |
| `LOAD_WS_TOKEN` | Skip the cookie exchange and use this Hocuspocus token. |
| `TEAM_ID`, `PROJECT_ID` | Override seed ids. |
| `CYCLE_IDS`, `DOC_IDS` | Comma-separated ids. |
| `LOAD_PREFIX` | Issue/doc title prefix. Default `[load]`. |
| `LOAD_GITHUB_SECRET` or `GITHUB_WEBHOOK_SECRET` | HMAC for `POST /api/webhooks/github` (`X-Hub-Signature-256: sha256=…`). Empty skips that target. |
| `LOAD_BETTERSTACK_SECRET` or `BETTERSTACK_WEBHOOK_SECRET` | HMAC for `POST /api/webhooks/betterstack` (`X-Signature`). Empty skips it. |
| `LOAD_GENERIC_SECRET` or `LOAD_WEBHOOK_SECRET` | Extra HMAC for `POST /api/webhooks/$LOAD_WEBHOOK_PROVIDER` (default `sentry`, header `sentry-hook-signature`). Empty skips that extra target. The seeded provider is signed on its own. |

Cleanup revokes and deletes every `load-test` PAT for the load user, deletes the load provider connection when `meta.loadTest` is set, and deletes issues whose title starts with `LOAD_PREFIX` (activity and comments cascade), Better Stack issues titled `[Incident] [load]…`, inbox rows whose delivery id starts with `load-`, webhook delivery rows whose payload contains the prefix, Figma load-test audit rows, and the load user's docs and sessions. The user, team, and project stay so the next setup can reuse them. A connected integration that was not created for the load run is left in place.

## What the scripts do

`board-edits.js` creates issues with `POST /api/v1/issues`, then patches workflow state (board move), `dueDate`, `cycleId`, and `priority`. Issue rows have no start date, so the Gantt edit is `PATCH /api/v1/projects/:id` with `startDate` and `targetDate`. Each VU sends `Authorization` for `pats[(__VU - 1) % pats.length]`. Readers call `GET /api/v1/issues` (team, project, and cycle), `GET /api/v1/cycles?teamId`, and `GET /api/v1/projects?teamId`. `GET /api/v1/issues` passes `cycleId` through to `listIssues`.

`sync-ws.js` opens `ws://host:1234/<docName>` the way Hocuspocus v2 does: each binary frame starts with the varstring document name `doc:<uuid>`, then an auth message (token + provider version `4.9.0`), a Yjs sync step 1, a precomputed Yjs update that inserts text into `Y.Text` `cline-plain`, and a short awareness burst. It records connect time, auth success, update round-trip (sync-status frame), and errors. Tokens come from `GET /api/realtime/token`.

`webhook-burst.js` posts signed bodies with `k6/crypto`. GitHub and Better Stack stay in the mix when their env secrets are set. The seeded provider is always signed for `POST /api/webhooks/<slug>` (token header, or `sha256=` HMAC-SHA256). Figma's body also carries the passcode so the handler records the ping locally. A target with an empty secret is skipped and does not count as an error.

## Reading the summary

k6 prints a table from `handleSummary` and writes `tests/load/results/<scenario>-<timestamp>.json` (gitignored).

- `avg rps` is `http_reqs` rate for that `scenario` tag.
- `peak rps` is the greater of that average and a VU-scaled estimate (`vus_max * reqs per iteration / iteration time`). It is an estimate, not a one-second max bucket.
- `p50` / `p95` / `p99` are `http_req_duration` milliseconds (`med`, `p(95)`, `p(99)`). Trend stats are `avg`, `min`, `med`, `p(90)`, `p(95)`, `p(99)`, `max`.
- `errors` prefers the scenario `Rate` (`board_errors`, `sync_errors`, `webhook_errors`). Sync also prints auth success, connect time, and update RTT.
- `rate limited` is the share of HTTP responses that were 429. Those count toward `rate_limited` and are not errors. The app limit is still 120 requests per 60 seconds per PAT.
- Thresholds fail the run above 2% HTTP failures, or when p95 duration is above 1500ms. Those numbers match `next dev`, not a production build. Medium and full sleep a random 0.5–1.5s between board iterations. Smoke does not.
