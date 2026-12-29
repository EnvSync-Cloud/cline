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
- `apps/web/src/components/docs/doc-column-layout.ts` — document column width, margin lane, outline clearance
- `apps/web/src/lib/actions/docs.ts` — create, update, delete
- `apps/web/src/app/p/[slug]/route.ts` — logged-out snapshot
- `packages/db/src/sql/0024_doc_properties.ts`

## Contracts

- Stored order is fractional `rank`. The sidebar can also show Title A–Z, Title Z–A, or Recently updated. That choice is `uiState.docTreeSort` (`manual` | `title-asc` | `title-desc` | `updated`) and does not rewrite ranks. Manual mode is the only mode that accepts drag-and-drop. Equal ranks tie-break by natural title (`PRD 00` before `PRD 27`). A drop rewrites sibling ranks so the order survives reload.
- Dragging starts from the grip. The grip must not call `preventDefault` on pointer down; dnd-kit ignores a pointer event that is already cancelled.
- Owners and members can delete a folder from the sidebar. An empty folder (no child folders and no `page` documents) is deleted. A folder that still has pages asks before unfiling those pages and deleting subfolders. Issue descriptions do not count as pages. There is no soft-delete column; a page that was removed or unfiled is not a child.
- `normalizeDocProperties` keeps `playbook: true` only when the stored value is exactly `true`. Status is empty, `draft`, `in_review`, or `final`.
- Owners and admins can delete a document. Delete refuses a document that still has children.
- The first paint of a document is HTML from the Yjs snapshot, or from Markdown in `plain_text` when the snapshot is still raw paragraphs. Pipe tables, links, inline code, headings, and lists are formatted in that HTML. The BlockSuite editor hydrates afterward and expands a note that is still raw Markdown.
- Saving plain text adds a document-to-issue link for each issue key in the body. Removing the key from the body does not remove a link someone saved.
- A logged-out related link on a public document points at `/p/doc-<id>` and only when the target is published and not restricted. Restricted titles never appear on a public page.
- The properties rail is the right-hand column on wide screens (about 280px) and a sheet on narrow screens.
- The document column is centered by `DocMarginComments`, not by a second max-width on the page. With no open margin thread and no comment draft the row is at most 768px and the column at most 704px. A visible thread or a draft widens the row to 1072px. The 304px lane is reserved only when the document area is at least 1072px wide, so the column stays 704px. On a narrower desktop the lane sits over the properties rail instead of shrinking the column. Wide tables scroll inside that column (`.cline-md-table`, and the editor table preview). The outline ticks sit in the left padding so they do not cover the column.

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

- Treat a title or updated sort as a rewrite of `rank`. Those modes are display-only. Manual mode is the stored order.
- Remove a doc-issue link just because the key disappeared from the body.
- Put a restricted document's title on a public page. A hidden count is a number only.
- Serve the Yjs socket to anonymous readers.
