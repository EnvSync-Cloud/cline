import { getSession } from "@/lib/auth";
import { getProviderConnection, upsertProviderConnection } from "@cline/db";
import { parseTriggerRules, recordAudit } from "@cline/integrations";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const session = await getSession();
  if (!session || session.user.role !== "admin") return NextResponse.json({ error: "Admin only." }, { status: 403 });
  const body = (await request.json().catch(() => ({}))) as { rules?: unknown };
  const rules = parseTriggerRules({ rules: body.rules });
  const existing = await getProviderConnection("triggerdev");
  if (!existing || existing.status === "disconnected") return NextResponse.json({ error: "Connect Trigger.dev first." }, { status: 400 });
  const meta: Record<string, unknown> = { ...existing.meta, rules };
  delete meta.webhookSecretEnc;
  await upsertProviderConnection({
    provider: "triggerdev",
    secrets: existing.secrets,
    meta,
    webhookSecret: existing.webhookSecret,
    externalLogin: existing.externalLogin,
  });
  await recordAudit({ actorId: session.user.id, action: "triggerdev.rules_saved", entityType: "integration", entityId: "triggerdev", metadata: { rules: rules.length } });
  return NextResponse.json({ ok: true, rules });
}
