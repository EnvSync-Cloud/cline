import { createServer } from "node:http";

/**
 * Hocuspocus Yjs sync server.
 *
 * TODO: Start a Hocuspocus WebSocket server on SYNC_PORT (default 1234).
 * TODO: Persist Yjs documents to Postgres (Neon), using a direct/unpooled
 *       connection for long-lived sync writes.
 * TODO: Add an authentication hook that validates the session / OIDC token
 *       and authorizes the requested document.
 * TODO: Wire Upstash Redis Pub/Sub for presence and lightweight event
 *       fan-out across instances. Degrade gracefully if Redis is unavailable
 *       (presence may be empty; sync and persistence must keep working).
 *
 * Left for local Grok CLI TeachX. Do not implement Yjs sync, auth, or Redis here.
 */

const port = Number(process.env.SYNC_PORT ?? 1234);

const server = createServer((_req, res) => {
  res.writeHead(501, { "content-type": "application/json" });
  res.end(
    JSON.stringify({
      error: "Not implemented",
      todo: "Hocuspocus server, Yjs Postgres persistence, auth hook, Upstash Redis Pub/Sub presence",
    }),
  );
});

server.listen(port, "0.0.0.0", () => {
  console.log(`[sync] stub listening on :${port}`);
  console.log(
    "[sync] TODO: Hocuspocus + Yjs Postgres persistence + auth hook + Redis Pub/Sub",
  );
});
