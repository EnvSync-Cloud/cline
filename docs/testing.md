# Tests

```bash
pnpm test:unit
pnpm test:e2e
pnpm test            # unit, then e2e
pnpm typecheck
```

`pnpm test:unit` runs `node:test` via `tsx` on `packages/*/src/**/*.test.ts`, `apps/web/src/**/*.test.ts`, and `services/mcp/src/**/*.test.ts`.

## End to end

Playwright uses `tests/e2e/specs`. `E2E_BASE_URL` defaults to `http://localhost:3000`. Set `E2E_START_SERVER=1` to boot the app from `E2E_SERVER_COMMAND` (default `pnpm --filter web start`). With a dev server already on `:3000`, leave `E2E_START_SERVER` unset.

## CI

`.github/workflows/ci.yml` runs on pushes to `main` and `overnight/**`, on pull requests, and on `workflow_dispatch`.

- **checks**: `pnpm install --frozen-lockfile`, `pnpm build:packages`, `pnpm typecheck`, `pnpm test:unit`.
- **e2e** (after checks): ParadeDB and Redis, `pnpm build:packages`, `pnpm db:migrate`, `node tests/e2e/support/ci-prepare.mjs`, `pnpm db:seed`, `pnpm db:seed:demo`, `pnpm --filter web build`, Playwright Chromium, `pnpm test:e2e`.

## Load

k6 scripts and the runner are documented in `tests/load/README.md`. They expect the web app on `:3000` and Hocuspocus accepting TCP on `:1234`.
