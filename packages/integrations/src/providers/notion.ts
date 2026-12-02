import { safeFetch } from "./shared.js";
import type { ProviderDefinition } from "./types.js";

const NOTION_VERSION = "2022-06-28";

export type NotionPreview = {
  title: string;
  icon: string | null;
  lastEdited: string | null;
  url: string;
  id: string;
};

function tokenOf(secrets: Record<string, string>): string {
  return (secrets.token || secrets.accessToken || secrets.apiKey || "").trim();
}

function notionHeaders(token: string): HeadersInit {
  return {
    Authorization: `Bearer ${token}`,
    "Notion-Version": NOTION_VERSION,
    "Content-Type": "application/json",
  };
}

async function notionFetch(token: string, path: string, init: RequestInit = {}): Promise<Response> {
  return safeFetch(`https://api.notion.com${path}`, { ...init, headers: { ...notionHeaders(token), ...(init.headers ?? {}) } });
}

function titleFrom(value: unknown): string {
  if (!value || typeof value !== "object") return "Untitled";
  const record = value as Record<string, unknown>;
  const props = record.properties;
  if (props && typeof props === "object") {
    for (const prop of Object.values(props as Record<string, unknown>)) {
      if (!prop || typeof prop !== "object") continue;
      const typed = prop as { type?: string; title?: { plain_text?: string }[] };
      if (typed.type === "title" && Array.isArray(typed.title)) {
        const text = typed.title.map((part) => part.plain_text ?? "").join("").trim();
        if (text) return text;
      }
    }
  }
  if (Array.isArray(record.title)) {
    const text = (record.title as { plain_text?: string }[]).map((part) => part.plain_text ?? "").join("").trim();
    if (text) return text;
  }
  return "Untitled";
}

function iconOf(value: unknown): string | null {
  if (!value || typeof value !== "object") return null;
  const icon = (value as { icon?: { emoji?: string; external?: { url?: string }; file?: { url?: string } } }).icon;
  if (!icon) return null;
  return icon.emoji ?? icon.external?.url ?? icon.file?.url ?? null;
}

export function notionIdFromUrl(url: string): string | null {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if (parsed.protocol !== "https:") return null;
  const host = parsed.hostname.toLowerCase();
  if (host !== "www.notion.so" && host !== "notion.so" && !host.endsWith(".notion.site") && host !== "notion.site") return null;
  const chunk = parsed.pathname.split("/").filter(Boolean).pop() ?? "";
  const compact = chunk.split("?")[0] ?? "";
  const raw = compact.includes("-") ? compact.slice(compact.lastIndexOf("-") + 1) : compact;
  if (!/^[0-9a-f]{32}$/i.test(raw)) return null;
  return `${raw.slice(0, 8)}-${raw.slice(8, 12)}-${raw.slice(12, 16)}-${raw.slice(16, 20)}-${raw.slice(20)}`;
}

async function credToken(explicit?: string): Promise<string> {
  if (explicit) return explicit;
  const { loadCredentials } = await import("./shared.js");
  const creds = await loadCredentials("notion");
  const token = creds ? tokenOf(creds.secrets) : "";
  if (!token) throw new Error("Notion is not connected.");
  return token;
}

export async function searchNotion(query: string, token?: string): Promise<unknown> {
  const resolved = await credToken(token);
  const response = await notionFetch(resolved, "/v1/search", { method: "POST", body: JSON.stringify({ query, page_size: 20 }) });
  if (!response.ok) throw new Error(`Notion search failed (${response.status}).`);
  return response.json();
}

export async function getNotionPage(id: string, token?: string): Promise<unknown> {
  const resolved = await credToken(token);
  const response = await notionFetch(resolved, `/v1/pages/${encodeURIComponent(id)}`);
  if (!response.ok) throw new Error(`Notion page failed (${response.status}).`);
  return response.json();
}

export async function queryNotionDatabase(id: string, token?: string, body: Record<string, unknown> = {}): Promise<unknown> {
  const resolved = await credToken(token);
  const response = await notionFetch(resolved, `/v1/databases/${encodeURIComponent(id)}/query`, { method: "POST", body: JSON.stringify(body) });
  if (!response.ok) throw new Error(`Notion database query failed (${response.status}).`);
  return response.json();
}

export async function previewNotionUrl(url: string, token?: string): Promise<NotionPreview | null> {
  const id = notionIdFromUrl(url);
  if (!id) return null;
  const page = (await getNotionPage(id, token)) as { last_edited_time?: string; url?: string };
  return { id, title: titleFrom(page), icon: iconOf(page), lastEdited: page.last_edited_time ?? null, url: page.url ?? url };
}

export const notionProvider: ProviderDefinition = {
  id: "notion",
  slug: "notion",
  label: "Notion",
  category: "Collaboration",
  description: "Search pages and databases, and preview Notion links on issues.",
  authType: "oauth2",
  docsUrl: "https://developers.notion.com/",
  fields: [
    { key: "token", label: "Internal integration token", secret: true, required: false, placeholder: "secret_… or ntn_…", help: "Leave empty when using OAuth." },
  ],
  capabilities: ["read", "embed", "oauth"],
  oauth: {
    authorizeUrl: "https://api.notion.com/v1/oauth/authorize",
    tokenUrl: "https://api.notion.com/v1/oauth/token",
    scopes: [],
    clientIdEnv: "NOTION_CLIENT_ID",
    clientSecretEnv: "NOTION_CLIENT_SECRET",
  },
  async test(ctx) {
    const token = tokenOf(ctx.secrets);
    if (!token) return { ok: false, message: "Add a Notion token or finish OAuth." };
    const response = await notionFetch(token, "/v1/users/me");
    if (!response.ok) return { ok: false, message: `Notion rejected the token (${response.status}).` };
    const body = (await response.json()) as { name?: string; bot?: { owner?: { user?: { name?: string } } } };
    return { ok: true, message: body.name || body.bot?.owner?.user?.name ? `Connected as ${body.name || body.bot?.owner?.user?.name}.` : "Notion token works." };
  },
};
