import type { McpAuthType, McpTransport } from "@cline/config";
import { canUseConnector, getConnectorSecret, storeConnectorTools, type ConnectorView } from "@cline/db";
import { assertSafeMcpUrl, callRemoteTool, connectorHeaders, listRemoteTools } from "@cline/integrations";
import { encryptSecret } from "@cline/helpers";

type Viewer = { id: string; role: "admin" | "member" };

export async function loadConnector(id: string, user: Viewer, purpose: "call" | "test") {
  const row = await getConnectorSecret(id);
  if (!row) throw new Error("Connector not found");
  if (row.scope === "user" && row.ownerId !== user.id && user.role !== "admin") throw new Error("Connector not found");
  if (row.scope === "workspace" && user.role !== "admin" && !canUseConnector(row, user)) throw new Error("You cannot use this connector.");
  if (purpose === "call" && !canUseConnector(row, user)) throw new Error("This connector is disabled.");
  await assertSafeMcpUrl(row.url);
  return {
    row,
    config: { url: row.url, transport: row.transport, headers: connectorHeaders(row) },
  };
}

export async function testStoredConnector(id: string, user: Viewer): Promise<ConnectorView> {
  const { config } = await loadConnector(id, user, "test");
  try {
    const tools = await listRemoteTools(config);
    return storeConnectorTools(id, tools, null);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Connection failed";
    await storeConnectorTools(id, [], message);
    throw new Error(message);
  }
}

export async function callStoredConnector(id: string, user: Viewer, name: string, args: Record<string, unknown>) {
  const loaded = await loadConnector(id, user, "call");
  const tool = name.trim();
  if (!tool) throw new Error("Choose a tool.");
  return { row: loaded.row, result: await callRemoteTool(loaded.config, tool, args) };
}

export function encodeConnectorSecrets(input: { authType: McpAuthType; secret?: string; headerName?: string; headerValue?: string }): { secretEnc?: string | null; headersEnc?: string | null } {
  if (input.authType === "none") return { secretEnc: null, headersEnc: null };
  if (input.authType === "bearer") {
    const secret = input.secret?.trim() ?? "";
    if (!secret) return {};
    return { secretEnc: encryptSecret(secret), headersEnc: null };
  }
  const headerName = input.headerName?.trim() ?? "";
  const headerValue = input.headerValue?.trim() ?? "";
  if (!headerValue) return {};
  if (!/^[A-Za-z0-9-]{1,40}$/.test(headerName)) throw new Error("Header name must be letters, numbers, or hyphens.");
  return { secretEnc: null, headersEnc: encryptSecret(JSON.stringify({ [headerName]: headerValue })) };
}

export function parseTransport(value: string): McpTransport {
  if (value === "sse" || value === "streamable_http") return value;
  throw new Error("Unknown MCP transport.");
}

export function parseAuthType(value: string): McpAuthType {
  if (value === "none" || value === "bearer" || value === "header") return value;
  throw new Error("Unknown MCP auth type.");
}
