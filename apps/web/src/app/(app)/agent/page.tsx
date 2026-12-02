import { AgentHome } from "@/components/agent/agent-home";
import { requireUser } from "@/lib/auth";
import { getPreferences } from "@cline/db";

export const dynamic = "force-dynamic";

export default async function AgentPage() {
  const { user } = await requireUser();
  const preferences = await getPreferences(user.id);
  const source = user.name?.trim() || user.email;
  const firstName = source.split(/\s+/)[0]?.split("@")[0] || "there";
  return <AgentHome userId={user.id} firstName={firstName} sendKey={preferences.commentSendKey} />;
}
