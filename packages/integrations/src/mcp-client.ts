import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { SSEClientTransport } from "@modelcontextprotocol/sdk/client/sse.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { decryptSecret } from "@cline/helpers";

export type McpToolInfo = {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
};

export type McpCallConfig = {
  url: string;
  transport: "streamable_http" | "sse";
  headers: Record<string, string>;
  timeoutMs?: number;
};

const DEFAULT_TIMEOUT_MS = 20_000;

function ipv4Private(ip: string): boolean {
  const parts = ip.split(".").map((part) => Number(part));
  if (parts.length !== 4 || parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) return true;
  const a = parts[0] ?? 0;
  const b = parts[1] ?? 0;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  if (a >= 224) return true;
  return false;
}

function ipv6Private(ip: string): boolean {
  const lower = ip.toLowerCase();
  if (lower === "::1" || lower === "::") return true;
  if (lower.startsWith("::ffff:")) {
    const mapped = lower.slice("::ffff:".length);
    if (isIP(mapped) === 4) return ipv4Private(mapped);
  }
  const first = lower.split(":")[0] || "0";
  const value = Number.parseInt(first, 16);
  if (!Number.isFinite(value)) return true;
  if (value >= 0xfe80 && value <= 0xfebf) return true;
  if (value >= 0xfc00 && value <= 0xfdff) return true;
  return false;
}

export function isPrivateAddress(address: string): boolean {
  const ip = address.replace(/^\[|\]$/g, "");
  if (ip.includes(":")) return ipv6Private(ip);
  return ipv4Private(ip);
}

function blockedHostname(host: string): boolean {
  return host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal") || host === "metadata.google.internal" || host === "0.0.0.0";
}

export async function assertSafeMcpUrl(raw: string, override?: { production?: boolean; allowPrivate?: boolean }): Promise<URL> {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    throw new Error("Connector URL is not valid.");
  }
  const production = override?.production ?? process.env.NODE_ENV === "production";
  const allowPrivate = override?.allowPrivate ?? (process.env.ALLOW_PRIVATE_MCP_HOSTS === "1" || !production);
  if (url.username || url.password) throw new Error("Connector URL cannot include credentials.");
  if (url.protocol !== "https:" && url.protocol !== "http:") throw new Error("Connector URL must be http or https.");
  if (production && url.protocol !== "https:") throw new Error("MCP connectors must use https.");
  const host = url.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  if (!allowPrivate && (blockedHostname(host) || (isIP(host) !== 0 && isPrivateAddress(host)))) {
    throw new Error("That MCP host is not allowed.");
  }
  if (!allowPrivate && isIP(host) === 0) {
    let records: { address: string }[] = [];
    try {
      records = await lookup(host, { all: true, verbatim: true });
    } catch {
      throw new Error("Could not resolve the MCP host.");
    }
    if (records.length === 0 || records.some((record) => isPrivateAddress(record.address))) {
      throw new Error("That MCP host is not allowed.");
    }
  }
  return url;
}

export function connectorHeaders(input: { authType: string; secretEnc: string | null; headersEnc: string | null }): Record<string, string> {
  const headers: Record<string, string> = {};
  if (input.authType === "bearer" && input.secretEnc) headers.Authorization = `Bearer ${decryptSecret(input.secretEnc)}`;
  if (input.headersEnc) {
    const parsed = JSON.parse(decryptSecret(input.headersEnc)) as Record<string, unknown>;
    for (const [key, value] of Object.entries(parsed)) {
      if (typeof value === "string" && /^[A-Za-z0-9-]{1,40}$/.test(key)) headers[key] = value;
    }
  }
  return headers;
}

function safeError(error: unknown): string {
  const message = error instanceof Error ? error.message : "MCP connector failed";
  return message.replace(/Bearer\s+\S+/gi, "Bearer [redacted]").slice(0, 500);
}

async function withClient<T>(config: McpCallConfig, work: (client: Client) => Promise<T>): Promise<T> {
  const url = await assertSafeMcpUrl(config.url);
  const timeoutMs = config.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const client = new Client({ name: "cline", version: "0.0.0" });
  const requestInit: RequestInit = { headers: config.headers };
  const transport = config.transport === "sse" ? new SSEClientTransport(url, { requestInit }) : new StreamableHTTPClientTransport(url, { requestInit });
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("MCP connector timed out")), timeoutMs);
  });
  try {
    await Promise.race([client.connect(transport), timeout]);
    return await Promise.race([work(client), timeout]);
  } catch (error) {
    throw new Error(safeError(error));
  } finally {
    if (timer) clearTimeout(timer);
    await client.close().catch(() => undefined);
  }
}

export async function listRemoteTools(config: McpCallConfig): Promise<McpToolInfo[]> {
  return withClient(config, async (client) => {
    const listed = await client.listTools();
    return listed.tools.map((tool) => ({
      name: tool.name,
      description: tool.description ?? "",
      inputSchema: (tool.inputSchema ?? { type: "object", properties: {} }) as Record<string, unknown>,
    }));
  });
}

export async function callRemoteTool(config: McpCallConfig, name: string, args: Record<string, unknown>): Promise<unknown> {
  return withClient(config, async (client) => client.callTool({ name, arguments: args }));
}
