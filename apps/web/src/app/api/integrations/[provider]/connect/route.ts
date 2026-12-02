import { getSession } from "@/lib/auth";
import { connectProvider, recordAudit } from "@cline/integrations";
import { parseIntegrationProvider } from "@cline/db";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function POST(request: Request, context: { params: Promise<{ provider: string }> }) {
  const session = await getSession();
  if (!session || session.user.role !== "admin") return NextResponse.json({ error: "Admin only." }, { status: 403 });
  const { provider: slug } = await context.params;
  const provider = parseIntegrationProvider(slug) ?? parseIntegrationProvider(slug.replace(/-/g, "_"));
  if (!provider && slug !== "google-sheets") return NextResponse.json({ error: "Unknown integration." }, { status: 404 });
  const body = (await request.json().catch(() => null)) as { fields?: Record<string, string>; externalLogin?: string } | null;
  try {
    const result = await connectProvider((provider ?? "google_sheets"), body?.fields ?? {}, body?.externalLogin);
    await recordAudit({ actorId: session.user.id, action: "integration.connected", entityType: "integration", entityId: provider ?? "google_sheets" });
    return NextResponse.json(result);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Connect failed.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
