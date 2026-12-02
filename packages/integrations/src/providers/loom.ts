import { assertPublicHttps, safeFetch } from "./shared.js";
import type { ProviderDefinition } from "./types.js";

const ID = /^[A-Za-z0-9]{8,64}$/;

export function loomShareId(url: string): string | null {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:") return null;
    const host = parsed.hostname.toLowerCase();
    if (host !== "www.loom.com" && host !== "loom.com") return null;
    const parts = parsed.pathname.split("/").filter(Boolean);
    if (parts[0] !== "share" && parts[0] !== "embed") return null;
    const id = parts[1] ?? "";
    return ID.test(id) ? id : null;
  } catch {
    return null;
  }
}

export function loomEmbedSrc(id: string): string | null {
  return ID.test(id) ? `https://www.loom.com/embed/${id}` : null;
}

export async function previewLoomUrl(url: string): Promise<{ title: string; thumbnailUrl: string | null; duration: number | null; html: string | null; embedSrc: string | null }> {
  const id = loomShareId(url);
  if (!id) throw new Error("Not a Loom share URL.");
  const endpoint = new URL("https://www.loom.com/v1/oembed");
  endpoint.searchParams.set("url", `https://www.loom.com/share/${id}`);
  assertPublicHttps(endpoint);
  const response = await safeFetch(endpoint.toString(), { headers: { Accept: "application/json" } });
  if (!response.ok) throw new Error(`Loom oEmbed failed (${response.status}).`);
  const body = (await response.json()) as { title?: string; thumbnail_url?: string; duration?: number; html?: string };
  return {
    title: body.title || "Loom",
    thumbnailUrl: typeof body.thumbnail_url === "string" ? body.thumbnail_url : null,
    duration: typeof body.duration === "number" ? body.duration : null,
    html: typeof body.html === "string" ? body.html : null,
    embedSrc: loomEmbedSrc(id),
  };
}

export const loomProvider: ProviderDefinition = {
  id: "loom",
  slug: "loom",
  label: "Loom",
  category: "Media & Design",
  description: "Unfurls loom.com/share links via the public oEmbed endpoint. An API key is optional (Loom Developer Apps) and is not required for embeds. Connecting records that Loom unfurls are enabled.",
  authType: "api_key",
  docsUrl: "https://dev.loom.com/",
  fields: [
    { key: "apiKey", label: "API key", secret: true, required: false, help: "Optional. Loom public app API key. Unfurl works without it." },
    { key: "appId", label: "Public app id", secret: false, required: false, placeholder: "Loom app id" },
  ],
  capabilities: ["embed", "read"],
  async test(ctx) {
    const key = (ctx.secrets.apiKey || "").trim();
    if (key && key.length < 8) return { ok: false, message: "Loom API key looks too short." };
    const sample = "https://www.loom.com/share/0123456789abcdef";
    if (!loomShareId(sample)) return { ok: false, message: "Loom share URL parser failed." };
    return { ok: true, message: "No credentials needed; unfurl enabled.", details: { sample } };
  },
};
