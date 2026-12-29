# Database

## Purpose

`@cline/db` owns the Drizzle schema, SQL migrations, queries, and seeds. Postgres is ParadeDB so keyword search can run in-process. See `docs/wiki/search.md` for search behavior.

## Owns

- `packages/db/src/migrate.ts` — ordered list of migrations
- `packages/db/src/migrate-cli.ts` — `pnpm db:migrate`
- `packages/db/src/sql/0032_effective_doc_role.ts` — latest migration. Document role used by search. It does not require ParadeDB.
- `packages/db/src/schema/index.ts` — public table exports
- `packages/db/src/client.ts` — pooled and unpooled connections
- `packages/db/src/seed.ts` — `pnpm db:seed`
- `packages/db/src/seed-demo.ts` — `pnpm db:seed:demo`
- `packages/db/src/queries/` — one module per area

## Contracts

- Each migration is a SQL string constant. `packages/db/src/migrate.ts` applies them in array order. Ids are unique.
- The latest id is `0032_effective_doc_role`. The next file uses `0033`.
- Do not edit a migration that has already been applied. Add a new file.
- `packages/db/src/schema/index.ts` does not re-export every schema module with `export *`. A table other packages import from `@cline/db` must be named in that barrel.
- Web and sync load `@cline/db` from `dist`. Rebuild after a type or export change.
- `pnpm db:seed` is the base workspace. `pnpm db:seed:demo` adds the feature-flow rows and skips rows that already exist. The demo seed's only updates fill blank fields.
- Boot-time migrate runs only when `RUN_MIGRATIONS_ON_BOOT` is on. `pnpm dev` does not migrate.

## Change recipes

Add a column or table:

1. Add the next SQL file in `packages/db/src/sql/`, numbered after `packages/db/src/sql/0032_effective_doc_role.ts`. Export the SQL string the same way that file does.
2. Import it and append `{ id, sql }` in `packages/db/src/migrate.ts`.
3. Update the Drizzle table under `packages/db/src/schema/`.
4. Export the table from `packages/db/src/schema/index.ts` when callers use `@cline/db`.
5. Put queries in `packages/db/src/queries/` and export them from `packages/db/src/index.ts` if the web app or integrations should call them.
6. `pnpm --filter @cline/db build`, then `pnpm db:migrate`.

Add demo data:

1. Edit `packages/db/src/seed-demo.ts`.
2. Use a deterministic id and `onConflictDoNothing`, or an update that writes only when the existing field is blank.
3. Run `pnpm db:seed:demo` twice. The second run inserts nothing.

## Verify

`pnpm --filter @cline/db build`

`pnpm db:migrate` against the local database.

## Do not

- Hand-edit an applied SQL file to "fix" a database that already ran it.
- Point a new query at a table that is only on the Drizzle object and missing from the migration.
- Make the demo seed delete rows or overwrite a value a person already set.
