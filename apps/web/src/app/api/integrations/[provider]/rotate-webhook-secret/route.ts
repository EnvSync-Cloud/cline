import { getSession } from "@/lib/auth";
import { recordAudit, rotateProviderWebhookSecret } from "@cline/integrations";
import { parseIntegrationProvider } from "@cline/db";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function POST(_request: Request, context: { params: Promise<{ provider: string }> }) {
  const session = await getSession();
  if (!session || session.user.role !== "admin") return NextResponse.json({ error: "Admin only." }, { status: 403 });
  const { provider: slug } = await context.params;
  const provider = parseIntegrationProvider(slug) ?? parseIntegrationProvider(slug.replace(/-/g, "_"));
  if (!provider) return NextResponse.json({ error: "Unknown integration." }, { status: 404 });
  try {
    const result = await rotateProviderWebhookSecret(provider);
    await recordAudit({ actorId: session.user.id, action: "integration.webhook_rotated", entityType: "integration", entityId: provider });
    return NextResponse.json(result);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Rotate failed.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
