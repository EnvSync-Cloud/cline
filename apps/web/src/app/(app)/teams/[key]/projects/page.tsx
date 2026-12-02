import { PhaseStub } from "@/components/shell/phase-stub";
import { loadVisibleTeam } from "@/lib/team-page";
import { EmptyState } from "@cline/ui";

export const dynamic = "force-dynamic";

export default async function TeamProjectsPage({ params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;
  const { team, allowed } = await loadVisibleTeam(key);
  if (!team) return <EmptyState title="Team not found" description="This shortcode is not an active team." />;
  if (!allowed) return <EmptyState title="Private team" description="You do not have access to this team." />;
  return <PhaseStub title={`${team.name} projects`} phase={4} />;
}
