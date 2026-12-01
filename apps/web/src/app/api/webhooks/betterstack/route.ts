import { mapIncidentToIssue, verifyBetterStackSignature } from "@cline/integrations";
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
  const issue = await mapIncidentToIssue(payload, raw);
  return NextResponse.json({ ok: true, issueId: issue?.id ?? null });
}
