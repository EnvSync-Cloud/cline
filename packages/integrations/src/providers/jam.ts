import { assertPublicHttps, createIssueFromExternal, safeFetch, verifyHmac } from "./shared.js";
import type { ProviderDefinition } from "./types.js";

function header(headers: Record<string, string>, name: string): string {
  const found = Object.entries(headers).find(([key]) => key.toLowerCase() === name.toLowerCase());
  return found?.[1] ?? "";
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" ? (value as Record<string, unknown>) : {};
}

export function jamShareId(url: string): string | null {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:") return null;
    if (!parsed.hostname.endsWith("jam.dev")) return null;
    const id = parsed.pathname.split("/").filter(Boolean).pop() ?? "";
    return /^[A-Za-z0-9_-]{6,}$/.test(id) ? id : null;
  } catch {
    return null;
  }
}

export async function previewJamUrl(url: string): Promise<{ title: string; html: string | null; thumbnailUrl: string | null; url: string } | null> {
  const parsed = new URL(url);
  assertPublicHttps(parsed);
  if (!parsed.hostname.endsWith("jam.dev")) throw new Error("Only jam.dev URLs can be unfurled.");
  const endpoint = new URL("https://jam.dev/api/oembed");
  endpoint.searchParams.set("url", parsed.toString());
  const response = await safeFetch(endpoint.toString(), { headers: { Accept: "application/json" } });
  if (response.ok) {
    const body = (await response.json()) as { title?: string; html?: string; thumbnail_url?: string };
    return { title: body.title || "Jam", html: body.html ?? null, thumbnailUrl: body.thumbnail_url ?? null, url: parsed.toString() };
  }
  const page = await safeFetch(parsed.toString(), { headers: { Accept: "text/html" } });
  if (!page.ok) return null;
  const html = await page.text();
  const title = /<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i.exec(html)?.[1] ?? "Jam";
  const image = /<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i.exec(html)?.[1] ?? null;
  return { title, html: null, thumbnailUrl: image, url: parsed.toString() };
}

export const jamProvider: ProviderDefinition = {
  id: "jam",
  slug: "jam",
  label: "Jam",
  category: "Bug Reporting",
  description: "Jam.dev bug reports arrive as webhooks and open a Cline bug. URL unfurl uses https://jam.dev/api/oembed and falls back to Open Graph. Jam's REST API is sparsely documented, so a stored API key is checked for shape and is not required for webhooks.",
  authType: "api_key",
  docsUrl: "https://jam.dev/docs",
  fields: [
    { key: "apiKey", label: "API key", secret: true, required: false, help: "Optional. Jam REST/GraphQL key when your workspace has one." },
    { key: "workspace", label: "Workspace", secret: false, required: false, placeholder: "workspace slug" },
  ],
  capabilities: ["webhook", "embed"],
  webhook: {
    signature: "token",
    header: "x-jam-token",
    events: ["jam.created"],
    userProvidedSecret: true,
    instructions: "Send Jam webhooks to this URL with the shared secret in x-jam-token (or Authorization: Bearer). jam.created creates a bug issue.",
  },
  async test(ctx) {
    const key = (ctx.secrets.apiKey || "").trim();
    if (key && key.length < 8) return { ok: false, message: "Jam API key looks too short." };
    try {
      await previewJamUrl("https://jam.dev");
    } catch (error) {
      return { ok: false, message: error instanceof Error ? error.message : "Jam oEmbed failed." };
    }
    return { ok: true, message: key ? "Jam oEmbed works and the API key shape looks valid." : "Jam oEmbed works. No API key stored." };
  },
  async handleWebhook(ctx) {
    const secret = (ctx.webhookSecret || ctx.secrets.webhookSecret || "").trim();
    const presented = header(ctx.headers, "x-jam-token") || header(ctx.headers, "authorization").replace(/^Bearer\s+/i, "");
    const signature = header(ctx.headers, "x-jam-signature");
    if (signature && secret) {
      if (!verifyHmac(ctx.rawBody, signature, secret, "sha256")) return { handled: false, message: "Bad Jam signature." };
    } else if (!secret || presented !== secret) {
      return { handled: false, message: "Jam webhook token did not match." };
    }
    const body = asRecord(ctx.payload);
    const event = String(body.event || body.type || ctx.event || "");
    if (event && event !== "jam.created") return { handled: true, message: "Ignored Jam event." };
    const jam = asRecord(body.jam || body.data || body);
    const link = String(jam.link || jam.url || "");
    const id = jamShareId(link) || String(jam.id || "");
    if (!id) return { handled: false, message: "No Jam id." };
    const title = String(jam.title || "Jam bug report");
    const device = String(jam.device || "");
    const browser = String(jam.browser || "");
    const consoleErrors = jam.consoleErrorCount ?? jam.console_error_count ?? "";
    const media = String(jam.screenshotUrl || jam.screenshot_url || jam.videoUrl || jam.video_url || "");
    const reporter = String(jam.reporter || jam.reporterEmail || jam.reporter_email || "");
    const created = await createIssueFromExternal({
      provider: "jam",
      externalId: id,
      externalUrl: link || null,
      title,
      description: [`Jam: ${link}`, reporter && `Reporter: ${reporter}`, device && `Device: ${device}`, browser && `Browser: ${browser}`, consoleErrors !== "" && `Console errors: ${consoleErrors}`, media && `Media: ${media}`].filter(Boolean).join("\n"),
      labels: ["bug"],
      kind: "ticket",
    });
    return { handled: true, issueIds: [created.id] };
  },
};
