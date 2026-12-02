import { listRemoteTools } from "../mcp-client.js";
import { recordAudit } from "../fanout.js";
import type { ProviderDefinition } from "./types.js";

export async function probeMcpServer(url: string): Promise<{ ok: boolean; message: string; latencyMs: number; toolCount: number }> {
  const started = Date.now();
  try {
    const tools = await listRemoteTools({ url, transport: "streamable_http", headers: {}, timeoutMs: 8_000 });
    const latencyMs = Date.now() - started;
    return { ok: true, message: `MCP reachable in ${latencyMs}ms with ${tools.length} tools.`, latencyMs, toolCount: tools.length };
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : "MCP check failed.", latencyMs: Date.now() - started, toolCount: 0 };
  }
}

export const cursorMcpProvider: ProviderDefinition = {
  id: "cursor_mcp",
  slug: "cursor-mcp",
  label: "Cursor MCP",
  category: "AI & Agents",
  description: "Install Cline as an MCP server in Cursor. Live check calls initialize and lists tools. Marking configured stores a connection row; it does not create API keys.",
  authType: "mcp",
  docsUrl: "https://docs.cursor.com/context/model-context-protocol",
  fields: [],
  capabilities: ["read"],
  dedicatedPage: "/settings/integrations/cursor-mcp",
  async test() {
    const { resolveMcpServerUrl } = await importServerUrl();
    const probe = await probeMcpServer(resolveMcpServerUrl());
    await recordAudit({ action: "cursor_mcp.test", entityType: "integration", entityId: "cursor_mcp", metadata: { ok: probe.ok, toolCount: probe.toolCount, latencyMs: probe.latencyMs } });
    return { ok: probe.ok, message: probe.message, details: { latencyMs: probe.latencyMs, toolCount: probe.toolCount } };
  },
};

async function importServerUrl(): Promise<{ resolveMcpServerUrl: () => string }> {
  const env = process.env.APP_ORIGIN?.replace(/\/$/, "") || "http://localhost:3000";
  const port = process.env.MCP_PORT || "3001";
  return {
    resolveMcpServerUrl() {
      try {
        const url = new URL(env);
        if (url.port === "3000") url.port = port;
        return `${url.origin}/mcp`;
      } catch {
        return `http://localhost:${port}/mcp`;
      }
    },
  };
}
