import { timingSafeEqual } from "node:crypto";
import { recordAudit } from "../fanout.js";
import { linkExternal, safeFetch } from "./shared.js";
import type { ProviderDefinition } from "./types.js";

export type FigmaPreview = {
  name: string;
  thumbnail: string | null;
  key: string;
  nodeId: string | null;
  url: string;
};

function tokenOf(secrets: Record<string, string>): string {
  return (secrets.token || secrets.accessToken || secrets.apiKey || "").trim();
}

function figmaHeaders(token: string, oauth: boolean): HeadersInit {
  return oauth ? { Authorization: `Bearer ${token}` } : { "X-Figma-Token": token };
}

function isOauth(secrets: Record<string, string>): boolean {
  return Boolean(secrets.accessToken) && !secrets.token;
}

async function figmaFetch(token: string, path: string, oauth: boolean): Promise<Response> {
  return safeFetch(`https://api.figma.com${path}`, { headers: figmaHeaders(token, oauth) });
}

export function figmaRefFromUrl(url: string): { key: string; nodeId: string | null } | null {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if (parsed.protocol !== "https:" || (parsed.hostname !== "www.figma.com" && parsed.hostname !== "figma.com")) return null;
  const match = parsed.pathname.match(/\/(?:file|design|proto|board)\/([A-Za-z0-9]+)/);
  if (!match) return null;
  const node = parsed.searchParams.get("node-id");
  return { key: match[1]!, nodeId: node ? node.replace(/-/g, ":") : null };
}

export async function getFigmaFile(key: string, token?: string): Promise<unknown> {
  const resolved = await resolve(token);
  const response = await figmaFetch(resolved.token, `/v1/files/${encodeURIComponent(key)}?depth=1`, resolved.oauth);
  if (!response.ok) throw new Error(`Figma file failed (${response.status}).`);
  return response.json();
}

export async function getFigmaNode(key: string, nodeId: string, token?: string): Promise<unknown> {
  const resolved = await resolve(token);
  const response = await figmaFetch(resolved.token, `/v1/files/${encodeURIComponent(key)}/nodes?ids=${encodeURIComponent(nodeId)}`, resolved.oauth);
  if (!response.ok) throw new Error(`Figma node failed (${response.status}).`);
  return response.json();
}

export async function previewFigmaUrl(url: string, token?: string): Promise<FigmaPreview | null> {
  const ref = figmaRefFromUrl(url);
  if (!ref) return null;
  const resolved = await resolve(token);
  const file = (await (async () => {
    const response = await figmaFetch(resolved.token, `/v1/files/${encodeURIComponent(ref.key)}?depth=1`, resolved.oauth);
    if (!response.ok) throw new Error(`Figma file failed (${response.status}).`);
    return response.json() as Promise<{ name?: string }>;
  })());
  let thumbnail: string | null = null;
  if (ref.nodeId) {
    const images = await figmaFetch(resolved.token, `/v1/images/${encodeURIComponent(ref.key)}?ids=${encodeURIComponent(ref.nodeId)}&format=png`, resolved.oauth);
    if (images.ok) {
      const body = (await images.json()) as { images?: Record<string, string | null> };
      thumbnail = body.images?.[ref.nodeId] ?? null;
    }
  }
  return { name: file.name || "Figma file", thumbnail, key: ref.key, nodeId: ref.nodeId, url };
}

export async function linkFigmaUrl(issueId: string, url: string, token?: string): Promise<FigmaPreview | null> {
  const preview = await previewFigmaUrl(url, token);
  if (!preview) return null;
  await linkExternal(issueId, {
    provider: "figma",
    externalId: preview.nodeId ? `${preview.key}:${preview.nodeId}` : preview.key,
    url,
    title: preview.name,
    kind: "issue",
  });
  await recordAudit({ action: "figma.linked", entityType: "issue", entityId: issueId, metadata: { key: preview.key } });
  return preview;
}

async function resolve(token?: string): Promise<{ token: string; oauth: boolean }> {
  if (token) return { token, oauth: token.startsWith("figd_") === false && token.includes(".") };
  const { loadCredentials } = await import("./shared.js");
  const creds = await loadCredentials("figma");
  if (!creds) throw new Error("Figma is not connected.");
  const value = tokenOf(creds.secrets);
  if (!value) throw new Error("Figma is not connected.");
  return { token: value, oauth: isOauth(creds.secrets) };
}

function tokensEqual(left: string, right: string): boolean {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export const figmaProvider: ProviderDefinition = {
  id: "figma",
  slug: "figma",
  label: "Figma",
  category: "Media & Design",
  description: "Preview Figma files and attach them to issues.",
  authType: "oauth2",
  docsUrl: "https://www.figma.com/developers/api",
  fields: [
    { key: "token", label: "Personal access token", secret: true, required: false, placeholder: "figd_…", help: "Or connect with OAuth." },
  ],
  capabilities: ["read", "embed", "webhook", "oauth"],
  oauth: {
    authorizeUrl: "https://www.figma.com/oauth",
    tokenUrl: "https://api.figma.com/v1/oauth/token",
    scopes: ["file_read"],
    clientIdEnv: "FIGMA_CLIENT_ID",
    clientSecretEnv: "FIGMA_CLIENT_SECRET",
  },
  webhook: {
    signature: "token",
    header: "x-figma-passcode",
    events: ["FILE_UPDATE", "PING"],
    instructions: "Set the webhook passcode to the integration webhook secret. Figma sends it as passcode in the JSON body.",
  },
  async test(ctx) {
    const token = tokenOf(ctx.secrets);
    if (!token) return { ok: false, message: "Add a Figma token or finish OAuth." };
    const response = await figmaFetch(token, "/v1/me", isOauth(ctx.secrets));
    if (!response.ok) return { ok: false, message: `Figma rejected the token (${response.status}).` };
    const body = (await response.json()) as { handle?: string; email?: string };
    return { ok: true, message: body.handle ? `Connected as ${body.handle}.` : "Figma token works." };
  },
  async handleWebhook(ctx) {
    const body = (ctx.payload ?? {}) as { passcode?: string; event_type?: string; file_key?: string; file_name?: string };
    const secret = ctx.webhookSecret || ctx.secrets.webhookSecret || "";
    if (!body.passcode || !secret || !tokensEqual(body.passcode, secret)) return { handled: false, message: "Passcode mismatch." };
    await recordAudit({ action: "figma.webhook", entityType: "integration", entityId: "figma", metadata: { event: body.event_type ?? ctx.event, fileKey: body.file_key ?? null } });
    return { handled: true, message: body.event_type ?? "ok" };
  },
};
