# Invariants

## Purpose

Rules that stay true across areas. An area page can be more specific. It does not override this page.

These were carried forward from the old root plans, then checked against the current code. The phased build checklists were not kept. Three old rules are retired: dark-theme-only, "reviews are linking only", and "do not start phase 9". Reviews, the roadmap, and Ask threads now have their own pages.

## Owns

- `packages/db/src/migrate.ts` for how schema change is applied
- `docs/wiki/invariants.md` for this list

## Contracts

- One organization. No `tenant_id` column and no org-switcher logic. The sidebar workspace menu is a header for that single workspace.
- Membership is invite-only. There is no public self-serve signup.
- Postgres and Drizzle are the database. Keyword search is ParadeDB BM25. See `docs/wiki/search.md` before adding another index.
- Redis is cache and pub/sub. Callers keep working when Redis is down. Redis Streams are not used.
- Uploaded media goes to R2 through presigned URLs. Object keys live in Postgres.
- BlockSuite, Yjs, and Hocuspocus are the rich-text surface for documents and issue descriptions. A public page serves a stored snapshot, not a live Yjs document.
- `audit_logs` is append-only. New mutations record an audit event. Rows are not updated or deleted.
- Deploy is Docker Compose with nginx, or `docker-compose.dokploy.yml`. Cloudflare Workers are not a deploy target.
- Cycles are the only timebox. Migration `packages/db/src/sql/0018_remove_sprints.ts` removed sprints.
- Saved views are filtered views. There is no freeform view builder.
- There is one GitHub App. See `docs/wiki/github.md`.
- An agent may propose a write. It does not complete, cancel, or reassign an issue. See `docs/wiki/agent.md`.

## Change recipes

1. Add a new cross-cutting rule on this page in the same change that introduces it.
2. Point the area page at this rule instead of copying a long version.
3. Append `docs/wiki/log.md`.

## Verify

Read this page before a change that adds a service, a database, a search engine, or a second realtime path.

## Do not

- Add a second tenant key, a second rich-text editor, or a second GitHub bot.
- Treat silence, a README sentence, or an old plan as approval for a new product surface. Ask.
