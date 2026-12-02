import { isAmqpEnabled, mapIncidentToIssue, publishInbound, verifyBetterStackSignature } from "@cline/integrations";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function POST(request: Request): Promise<NextResponse> {
  const raw = await request.text();
  const signature = request.headers.get("x-signature") ?? "";
  if (!(await verifyBetterStackSignature(raw, signature))) {
    return NextResponse.json({ error: "Invalid signature" }, { status: 401 });
  }
  let payload: unknown;
  try {
    payload = JSON.parse(raw) as unknown;
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  if (isAmqpEnabled()) {
    const published = await publishInbound("betterstack", "incident", {
      id: crypto.randomUUID(),
      kind: "inbound",
      provider: "betterstack",
      event: "incident",
      receivedAt: new Date().toISOString(),
      attempts: 0,
      payload,
      rawBody: raw,
    });
    if (published.ok) return NextResponse.json({ ok: true, queued: true }, { status: 202 });
  }
  const issue = await mapIncidentToIssue(payload, raw);
  return NextResponse.json({ ok: true, issueId: issue?.id ?? null });
}
