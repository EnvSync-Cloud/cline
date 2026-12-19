# Web

## Purpose

`apps/web` is the Next.js App Router UI and the HTTP API. Authenticated product routes live under `apps/web/src/app/(app)/`. Logged-out routes include `apps/web/src/app/login/page.tsx`, `apps/web/src/app/changelog/page.tsx`, and `apps/web/src/app/p/[slug]/route.ts`.

## Owns

- `apps/web/next.config.ts` — standalone output; `@cline/ui` is transpiled; other `@cline/*` packages are server externals loaded from `dist`
- `apps/web/src/lib/actions/index.ts` — barrel of server actions
- `apps/web/src/lib/actions/planning.ts` — projects, initiatives, views, workflows, releases, cycles, the public roadmap
- `apps/web/src/lib/actions/inbox-sync.ts` — inbox, GitHub login and repos, automations, release tags
- `apps/web/src/middleware.ts` — the Next.js middleware export; leave the export in place

## Contracts

- A type change in `@cline/config`, `@cline/helpers`, `@cline/db`, or `@cline/integrations` is invisible to the running app until that package is rebuilt and the dev server restarts. `packages/db/src/seed-demo.ts` runs from source and is the exception.
- New server actions go in a file under `apps/web/src/lib/actions/` and are re-exported from `apps/web/src/lib/actions/index.ts`.
- A new authenticated page goes under `apps/web/src/app/(app)/`. A public page stays outside that group.
- `"use server"` stays off the actions barrel. Each action module opts in itself.

## Change recipes

Add a page:

1. Add `page.tsx` under `apps/web/src/app/(app)/` for a signed-in screen, or next to `apps/web/src/app/changelog/page.tsx` for a logged-out screen.
2. Load data from an existing query in `packages/db/src/queries/` or add one. Follow `docs/wiki/database.md` if the shape is new.
3. Put mutations in `apps/web/src/lib/actions/` and export them from `apps/web/src/lib/actions/index.ts`.

Make a package type visible to the app:

1. `pnpm build:packages` (order: `@cline/config`, `@cline/helpers`, `@cline/db`, `@cline/integrations`).
2. Restart `pnpm dev`.

## Verify

`pnpm --filter web typecheck`

Open the route in the browser when the change is visible UI. `pnpm dev` is already the usual server on port 3000.

## Do not

- Run `next build` inside `apps/web` while developing. It clobbers `.next`.
- Import a workspace package's `src` from the Next server and expect the running app to see it. The server uses `dist`.
- Add a product route by editing only a sidebar link. The page file has to exist.
