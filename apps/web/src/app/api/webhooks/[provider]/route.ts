import { randomUUID } from "node:crypto";
import { getProviderConnection } from "@cline/db";
import { getProvider, isAmqpEnabled, processInboundWebhook, publishInbound, verifyHmac } from "@cline/integrations";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

function headerMap(request: Request): Record<string, string> {
  const headers: Record<string, string> = {};
  request.headers.forEach((value, key) => {
    headers[key.toLowerCase()] = value;
  });
  return headers;
}

export async function POST(request: Request, context: { params: Promise<{ provider: string }> }) {
  const { provider: slug } = await context.params;
  const definition = getProvider(slug);
  if (!definition?.webhook) return NextResponse.json({ error: "Unknown integration." }, { status: 404 });
  const connection = await getProviderConnection(definition.id);
  if (!connection || connection.status === "disconnected" || !connection.webhookSecret) return NextResponse.json({ error: "Not connected." }, { status: 404 });
  const raw = await request.text();
  const headers = headerMap(request);
  const signature = headers[definition.webhook.header.toLowerCase()];
  const algo = definition.webhook.signature === "hmac-sha1" ? "sha1" : "sha256";
  let ok = false;
  if (definition.webhook.signature === "none") ok = true;
  else if (definition.webhook.signature === "token") ok = signature === connection.webhookSecret;
  else ok = verifyHmac(raw, signature, connection.webhookSecret, algo, definition.webhook.signature === "hmac-sha256" ? "sha256=" : undefined);
  if (!ok) return NextResponse.json({ error: "Invalid signature." }, { status: 401 });
  let payload: unknown = {};
  try {
    payload = raw ? JSON.parse(raw) : {};
  } catch {
    payload = { raw };
  }
  const event = headers["x-event-type"] || definition.webhook.events[0] || "webhook";
  if (isAmqpEnabled()) {
    const published = await publishInbound(definition.slug, event, {
      id: randomUUID(),
      kind: "inbound",
      provider: definition.slug,
      event,
      receivedAt: new Date().toISOString(),
      attempts: 0,
      payload,
      rawBody: raw,
      headers,
    });
    if (published.ok) return NextResponse.json({ accepted: true }, { status: 202 });
  }
  await processInboundWebhook(definition.slug, event, payload, { rawBody: raw, headers });
  return NextResponse.json({ ok: true });
}
