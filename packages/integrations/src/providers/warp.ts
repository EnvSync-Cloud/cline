import { assertPublicHttps, safeFetch } from "./shared.js";
import type { ProviderDefinition } from "./types.js";

export function warpDeepLink(input: { command?: string; cwd?: string }): string {
  const url = new URL("warp://action/new_tab");
  if (input.cwd) url.searchParams.set("path", input.cwd);
  if (input.command) url.searchParams.set("command", input.command);
  return url.toString();
}

export function warpMcpConfig(serverUrl: string): { servers: Record<string, { url: string }> } {
  return { servers: { cline: { url: serverUrl } } };
}

function keyLooksValid(value: string): boolean {
  return value.length >= 8 && value.length <= 256 && !/\s/.test(value);
}

export const warpProvider: ProviderDefinition = {
  id: "warp",
  slug: "warp",
  label: "Warp",
  category: "AI & Agents",
  description:
    "Linked connection only. Real: Warp deep links (warp://action/new_tab) and an MCP JSON snippet for Settings > AI > Manage MCP servers. Best-effort: API key format check. Warp has no public issue API, so issues are not synced.",
  authType: "api_key",
  docsUrl: "https://docs.warp.dev",
  fields: [
    { key: "apiKey", label: "API key", secret: true, required: false, help: "Optional. Stored encrypted. There is no public Warp issue API to call." },
    { key: "workspaceUrl", label: "Warp Drive link", secret: false, required: false, kind: "url", placeholder: "https://app.warp.dev/…" },
  ],
  capabilities: ["embed", "mcp"],
  async test(ctx) {
    const key = (ctx.secrets.apiKey || "").trim();
    const workspace = String(ctx.meta.workspaceUrl || ctx.secrets.workspaceUrl || "").trim();
    if (workspace) {
      let parsed: URL;
      try {
        parsed = new URL(workspace);
        assertPublicHttps(parsed);
      } catch {
        return { ok: false, message: "Workspace URL must be a public https link." };
      }
      if (!parsed.hostname.endsWith("warp.dev")) return { ok: false, message: "Workspace URL must be on warp.dev." };
    }
    const link = warpDeepLink({ cwd: "~", command: "echo cline" });
    if (!link.startsWith("warp://action/new_tab")) return { ok: false, message: "Could not build a Warp deep link." };
    if (!key) return { ok: true, message: "Linked. Deep links work. No API key stored.", details: { deepLink: link, api: "none" } };
    if (!keyLooksValid(key)) return { ok: false, message: "API key format looks wrong." };
    try {
      const response = await safeFetch("https://app.warp.dev/", { method: "GET" });
      return { ok: response.ok || response.status < 500, message: "Key format is valid. Warp has no documented issue API; deep links are the real integration.", details: { deepLink: link, ping: response.status } };
    } catch {
      return { ok: true, message: "Key format is valid. Warp host was unreachable; deep links still work locally.", details: { deepLink: link } };
    }
  },
};
