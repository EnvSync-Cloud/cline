import { ScriptManager } from "@/components/settings/script-manager";
import { listDeployBindings, listDeployRuns, listDeployScripts, listTeams, listWorkflows } from "@cline/db";

export const dynamic = "force-dynamic";

export default async function ScriptsSettingsPage() {
  const [scripts, bindings, runs, workflows, teams] = await Promise.all([listDeployScripts(), listDeployBindings(), listDeployRuns(), listWorkflows(), listTeams()]);
  return <ScriptManager scripts={scripts} bindings={bindings} runs={runs} workflows={workflows} teams={teams} />;
}
