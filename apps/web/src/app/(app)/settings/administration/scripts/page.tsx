import { ScriptManager } from "@/components/settings/script-manager";
import { listDeployBindings, listDeployRuns, listDeployScripts, listWorkflows } from "@cline/db";

export const dynamic = "force-dynamic";

export default async function ScriptsSettingsPage() {
  const [scripts, bindings, runs, workflows] = await Promise.all([listDeployScripts(), listDeployBindings(), listDeployRuns(), listWorkflows()]);
  return <ScriptManager scripts={scripts} bindings={bindings} runs={runs} workflows={workflows} />;
}
