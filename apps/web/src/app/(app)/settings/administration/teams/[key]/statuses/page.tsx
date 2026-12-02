import { TeamStatuses } from "@/components/settings/team-statuses";
import { pickTeamWorkflow } from "@/lib/team-settings-data";
import type { WorkflowCategory } from "@cline/config/constants";
import { listWorkflows } from "@cline/db";
import { TeamNotFound } from "@/components/settings/team-not-found";
import { loadTeamContext } from "@/lib/team-settings-data";

export const dynamic = "force-dynamic";

export default async function Page({ params }: { params: Promise<{ key: string }> }) {
  const ctx = await loadTeamContext((await params).key);
  if (!ctx) return <TeamNotFound />;
  const { workflow, own } = pickTeamWorkflow(await listWorkflows(), ctx.team.id);
  return <TeamStatuses team={ctx.lite} workflowId={workflow?.id ?? null} workflowName={workflow?.name ?? "default"} own={own} states={(workflow?.states ?? []).map((state) => ({ ...state, category: state.category as WorkflowCategory }))} isAdmin={ctx.isAdmin} />;
}
