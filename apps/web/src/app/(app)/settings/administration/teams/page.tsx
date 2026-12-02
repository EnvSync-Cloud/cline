import { TeamsPanel } from "@/components/settings/teams-panel";
import { getSession } from "@/lib/auth";
import { listTeamTree } from "@cline/db";

export const dynamic = "force-dynamic";

export default async function TeamsPage() {
  const session = await getSession();
  const tree = session ? await listTeamTree({ id: session.user.id, role: session.user.role }) : [];
  return <TeamsPanel tree={tree} />;
}
