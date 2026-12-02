import { getSession } from "@/lib/auth";
import { testStoredConnector } from "@/lib/connector-runtime";
import { recordAudit } from "@cline/integrations";
import { NextResponse } from "next/server";
import { z } from "zod";

export const dynamic = "force-dynamic";

export async function POST(_request: Request, context: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await context.params;
  if (!z.string().uuid().safeParse(id).success) return NextResponse.json({ error: "Connector not found" }, { status: 404 });
  try {
    const row = await testStoredConnector(id, session.user);
    await recordAudit({ actorId: session.user.id, action: "mcp_connector.tested", entityType: "mcp_connector", entityId: id, metadata: { tools: row.tools.length } });
    return NextResponse.json({ tools: row.tools, status: row.status });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Connection failed";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
