import { LabelManager } from "@/components/settings/label-manager";
import { getSession } from "@/lib/auth";
import { getLabelMeta } from "@/lib/label-meta";
import { listLabels, listTeams } from "@cline/db";

export const dynamic = "force-dynamic";

export default async function ProjectLabelsPage() {
  const session = await getSession();
  if (!session) return null;
  const [labels, meta, teams] = await Promise.all([listLabels({ scope: "project", includeArchived: true }), getLabelMeta("project"), listTeams()]);
  return <LabelManager labels={labels} scope="project" meta={meta} teams={teams.map((team) => ({ id: team.id, name: team.name }))} />;
}
