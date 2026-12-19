# Realtime

## Purpose

`services/sync` is the Hocuspocus server for collaborative documents. It authenticates every socket, loads and stores Yjs snapshots in Postgres, and optionally fans presence through Redis.

The browser URL is `NEXT_PUBLIC_SYNC_URL` (`ws://localhost:1234/ws` in `.env.example`). The server also accepts a WebSocket on `/`.

## Owns

- `services/sync/src/index.ts` — listen, auth, snapshot fetch/store, `/health`, presence
- `packages/db/src/queries/docs.ts` — snapshot load and save used by the sync server
- `apps/web/src/app/api/realtime/token/route.ts` — mints the socket token the editor sends
- `apps/web/src/app/api/live/route.ts` — server-sent workspace events for boards and the document list (Redis). This is separate from the Yjs socket.
- `apps/web/src/components/shell/workspace-live.tsx` — subscribes and calls `router.refresh()`. It stops that timer on `pagehide`, so a reload does not refresh a document that is going away.

## Contracts

- Port comes from `SYNC_PORT` (default 1234).
- `GET /health` returns `{"ok":true}`.
- Upgrade is allowed for `/` and `/ws` only.
- Auth uses the same signing secret as the web app. The token's user must be an active account with a role on that document. Viewers and commenters connect read-only.
- Document channels parse to a doc id. Unknown names are rejected.
- Redis presence turns off when `REDIS_URL` is missing or the ping fails. Editing still works.
- On startup the process calls `installInboxSync()` and `installAgentHooks()` from `@cline/integrations`, then migrates only when boot migrations are enabled.

## Change recipes

Change who may edit:

1. Adjust the role check in `services/sync/src/index.ts` (`onAuthenticate`).
2. Keep the document lookup and the read-only flag for viewer and commenter.

Change what is persisted:

1. Keep fetch and store going through the database snapshot helpers used in `services/sync/src/index.ts`.
2. Plain text extracted from the snapshot is what search and links read later. See `docs/wiki/search.md` and `docs/wiki/documents.md`.

## Verify

`pnpm dev:sync`, then `curl -fsS http://127.0.0.1:1234/health`.

Open a document. The editor socket should reach `NEXT_PUBLIC_SYNC_URL`.

## Do not

- Add a second CRDT server or put Yjs on the Next.js process.
- Serve the live Yjs document on a public `/p/` route. Public pages use snapshots. See `docs/wiki/documents.md`.
- Require Redis for the socket to accept connections.
