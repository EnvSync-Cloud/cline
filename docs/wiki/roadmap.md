# Roadmap

## Purpose

The private roadmap at `/roadmap` is the source of truth. A published view plus `public_on_roadmap` decides what `/p/[slug]` shows. Shipped is a public bucket, not a fourth column.

## Owns

- `packages/db/src/queries/roadmap-public.ts` — column and bucket rules, public HTML
- `packages/db/src/queries/roadmap.ts` — private board data and saved views
- `packages/db/src/schema/roadmap.ts` — `public_roadmaps` and `roadmap_views`
- `packages/db/src/sql/0030_roadmap_planner.ts`
- `apps/web/src/app/(app)/roadmap/page.tsx` and `apps/web/src/components/roadmap/roadmap-board.tsx`
- `apps/web/src/app/(app)/settings/features/roadmap/page.tsx` — settings stay here
- `apps/web/src/app/p/[slug]/route.ts` — logged-out HTML, after a published doc snapshot miss

## Contracts

- Columns are `now`, `next`, and `later`. An empty column uses `defaultRoadmapColumn` in `packages/db/src/queries/roadmap-public.ts`: done, complete, completed, canceled, cancelled, or shipped maps to `later`; progress, active, started, or building maps to `now`; everything else maps to `next`.
- Public buckets are `planned`, `building`, and `shipped`. An empty bucket is derived: a done item is Shipped, a `now` column is Building, otherwise Planned. An explicit bucket wins.
- The public summary is `public_summary` only.
- A quarter normalizes to `YYYY Qn`. Anything else throws `Use a quarter like 2026 Q2.`
- Saved views store `timeline`, `columns`, or `list`, plus filters and a published flag. At most one view is published (partial unique index).
- With a published view, `/p/[slug]` shows items that match that view's filters and have `public_on_roadmap`. With no published view, it shows every `public_on_roadmap` item.
- The command palette Roadmap link points at `/roadmap`.

## Change recipes

Change column or bucket rules:

1. Edit `defaultRoadmapColumn` or `publicBucketLabel` in `packages/db/src/queries/roadmap-public.ts`.
2. Keep `apps/web/src/components/roadmap/roadmap-board.tsx` on those helpers so the private board and the public page agree.

Add a saved view field:

1. Add a column via `docs/wiki/database.md` on `roadmap_views` in `packages/db/src/schema/roadmap.ts`.
2. `roadmap_views` is not re-exported from `packages/db/src/schema/index.ts`. Importers that need the table use `packages/db/src/schema/roadmap.ts` directly. The demo seed does this.

## Verify

`pnpm test:unit` includes `packages/db/src/queries/roadmap-public.test.ts`.

Open `/roadmap` while signed in, and `/p/roadmap` while logged out, after `pnpm db:seed:demo`.

## Do not

- Add Shipped as a fourth column.
- Filter archived teams again on the roadmap page. `listTeams` already drops them.
- Let the public page read a field other than the public summary.
