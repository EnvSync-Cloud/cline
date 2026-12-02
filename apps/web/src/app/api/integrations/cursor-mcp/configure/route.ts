import { getSession } from "@/lib/auth";
import { upsertProviderConnection } from "@cline/db";
import { recordAudit } from "@cline/integrations";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function POST() {
  const session = await getSession();
  if (!session || session.user.role !== "admin") return NextResponse.json({ error: "Admin only." }, { status: 403 });
  await upsertProviderConnection({ provider: "cursor_mcp", scope: "workspace", secrets: {}, meta: { markedConfigured: true } });
  await recordAudit({ actorId: session.user.id, action: "integration.connected", entityType: "integration", entityId: "cursor_mcp" });
  return NextResponse.json({ connected: true });
}
