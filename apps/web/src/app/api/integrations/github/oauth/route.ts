import { getSession } from "@/lib/auth";
import { recordAudit, unlinkGithubAccount } from "@cline/integrations";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

/** Unlinks the current member's GitHub account. */
export async function DELETE() {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  await unlinkGithubAccount(session.user.id);
  await recordAudit({ actorId: session.user.id, action: "github.account_unlinked", entityType: "user", entityId: session.user.id });
  return NextResponse.json({ ok: true });
}
