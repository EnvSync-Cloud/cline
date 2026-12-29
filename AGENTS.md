# AGENTS.md

Read this file, then `docs/wiki/index.md`, then the one area page for the change. Open a source file when that page names it, or when the page is wrong. Do not walk the tree to find where a feature lives.

After a behavior change, update that area page and append one line to `docs/wiki/log.md`. Run `node scripts/lint-wiki.mjs`. If no area page covers the task, add one. Do not add a plan file at the repo root.

## Commands

```bash
pnpm install
pnpm build:packages
pnpm dev                  # Next.js :3000
pnpm dev:sync             # Hocuspocus :1234
pnpm dev:mcp              # MCP HTTP :3001
pnpm db:migrate
pnpm db:seed
pnpm db:seed:demo
pnpm typecheck
pnpm test:unit
pnpm --filter web typecheck
pnpm --filter @cline/db build
```

`pnpm dev`, `pnpm dev:sync`, and `pnpm dev:mcp` build workspace packages first and load the repo-root `.env` through `packages/config/with-root-env.mjs`. A bare `next dev` reads `apps/web/.env` only. `pnpm dev` does not migrate.

When a package type changes, build in this order: `@cline/config`, `@cline/helpers`, `@cline/db`, `@cline/integrations`, then the web app. `pnpm build:packages` does the package step. `apps/web/next.config.ts` loads those packages from `dist` (`serverExternalPackages`). `@cline/ui` is transpiled from source. Seed scripts run through `tsx` and do not need a package rebuild to execute.

## Database

Migrations are SQL string constants in `packages/db/src/sql/`, registered in `packages/db/src/migrate.ts`. The latest applied id is `0032_effective_doc_role`. The next file is `0033`. Do not edit a migration that has already been applied.

## Commits

Sign commits. Do not commit `.env`, `dist`, or `test-results/`.

## Wiki

Page shape, ingest, query, and lint rules: `docs/wiki/AGENTS.md`.
Product rules that outlive a single area: `docs/wiki/invariants.md`.
