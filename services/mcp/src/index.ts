import { createServer } from "node:http";

/**
 * MCP server (STDIO + HTTP).
 *
 * TODO: Serve the MCP protocol over STDIO (local/dev) and HTTP at `/mcp`.
 * TODO: Authenticate HTTP clients with MCP_API_KEY and/or MCP_ALLOWED_IPS.
 * TODO: Expose issue and doc tools (create/list/update issues, read/write docs)
 *       backed by Postgres.
 *
 * Left for local Grok CLI TeachX. Do not implement MCP transport, auth, or tools here.
 */

const port = Number(process.env.MCP_PORT ?? 3001);

const server = createServer((req, res) => {
  const url = req.url ?? "/";
  if (url === "/mcp" || url.startsWith("/mcp/")) {
    res.writeHead(501, { "content-type": "application/json" });
    res.end(
      JSON.stringify({
        error: "Not implemented",
        todo: "STDIO + HTTP /mcp server with API-key/IP auth and issue/doc tools",
      }),
    );
    return;
  }

  res.writeHead(404, { "content-type": "application/json" });
  res.end(JSON.stringify({ error: "Not found" }));
});

server.listen(port, "0.0.0.0", () => {
  console.log(`[mcp] stub listening on :${port}`);
  console.log("[mcp] TODO: STDIO + HTTP /mcp, API-key/IP auth, issue/doc tools");
});
