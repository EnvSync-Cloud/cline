import { recordAudit } from "@cline/integrations";
import { getSession, type SessionUser } from "./auth";

export async function actor(): Promise<SessionUser> {
  const session = await getSession();
  if (!session) throw new Error("You need a session before changing the workspace.");
  return session.user;
}

export async function actorId(): Promise<string> {
  return (await actor()).id;
}

export async function requireAdmin(): Promise<SessionUser> {
  const user = await actor();
  if (user.role !== "admin") throw new Error("Only an admin can do that.");
  return user;
}

export async function audit(action: string, entityType: string, entityId: string | null, metadata?: Record<string, unknown>) {
  try {
    await recordAudit({ actorId: await actorId(), action, entityType, entityId, metadata });
  } catch (error) {
    console.error("[audit]", error instanceof Error ? error.message : error);
  }
}
