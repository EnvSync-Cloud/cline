# Documents

## Purpose

Documents are a folder tree ordered by fractional rank, edited in BlockSuite, and synced as Yjs. Properties (date, attendees, status, context, playbook) show in a rail. Public readers get a snapshot, not the live document.

## Owns

- `packages/db/src/queries/docs.ts` — tree, roles, snapshots
- `packages/db/src/view.ts` — `normalizeDocProperties`
- `packages/db/src/queries/doc-links.ts` — links from a document to an issue, project, release, or document
- `packages/db/src/queries/publish.ts` — public snapshot slug `doc-<id>`
- `apps/web/src/components/docs/doc-tree.tsx` — sidebar order and drag
- `apps/web/src/components/docs/doc-properties.tsx` — the rail, including the Playbook checkbox
- `apps/web/src/components/docs/doc-chrome.tsx` — title, actions, Ask entry
- `apps/web/src/lib/actions/docs.ts` — create, update, delete
- `apps/web/src/app/p/[slug]/route.ts` — logged-out snapshot
- `packages/db/src/sql/0024_doc_properties.ts`

## Contracts

- Order is fractional rank, not title sort.
- `normalizeDocProperties` keeps `playbook: true` only when the stored value is exactly `true`. Status is empty, `draft`, `in_review`, or `final`.
- Owners and admins can delete a document. Delete refuses a document that still has children.
- Saving plain text adds a document-to-issue link for each issue key in the body. Removing the key from the body does not remove a link someone saved.
- A logged-out related link on a public document points at `/p/doc-<id>` and only when the target is published and not restricted. Restricted titles never appear on a public page.
- The properties rail is the right-hand column on wide screens (about 280px) and a sheet on narrow screens.

## Change recipes

Add a property:

1. Extend `DocProperties` and `normalizeDocProperties` in `packages/db/src/view.ts`. Unknown values must collapse to the empty default so old rows still load.
2. Add the control in `apps/web/src/components/docs/doc-properties.tsx`.
3. If the column is new rather than another key inside the JSON properties object, add a migration. See `docs/wiki/database.md`.

Publish behavior:

1. Edit `packages/db/src/queries/publish.ts`.
2. Keep the public href on `/p/doc-<id>` so existing links keep working.
3. The route is `apps/web/src/app/p/[slug]/route.ts`, shared with the public roadmap.

## Verify

`pnpm test:unit` includes `packages/db/src/view-properties.test.ts`.

Open a document, toggle Playbook, reload, and confirm the checkbox stayed. The demo seed includes "Triage this issue" (playbook) and "Sprint planning notes" (date and attendees).

## Do not

- Sort the sidebar by title and ignore rank.
- Remove a doc-issue link just because the key disappeared from the body.
- Put a restricted document's title on a public page. A hidden count is a number only.
- Serve the Yjs socket to anonymous readers.
