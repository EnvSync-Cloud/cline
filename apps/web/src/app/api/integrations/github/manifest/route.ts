import { getSession } from "@/lib/auth";
import { disconnectGithubApp, getStoredGithubApp, recordAudit } from "@cline/integrations";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

/** Admin only. Forgets the registered GitHub App. The app itself stays on GitHub until deleted there. */
export async function DELETE() {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (session.user.role !== "admin") return NextResponse.json({ error: "Only an admin can disconnect the GitHub App." }, { status: 403 });
  const app = await getStoredGithubApp();
  await disconnectGithubApp();
  await recordAudit({ actorId: session.user.id, action: "github.app_disconnected", entityType: "integration", entityId: "github", metadata: app ? { appId: app.appId, slug: app.slug } : {} });
  return NextResponse.json({ ok: true, htmlUrl: app?.htmlUrl ?? null });
}
