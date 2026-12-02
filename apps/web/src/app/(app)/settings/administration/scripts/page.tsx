import { ScriptManager } from "@/components/settings/script-manager";
import { listDeployBindings, listDeployRuns, listDeployScripts, listTeams, listWorkflows } from "@cline/db";

export const dynamic = "force-dynamic";

export default async function ScriptsSettingsPage() {
  const [scripts, bindings, runs, workflows, teams] = await Promise.all([listDeployScripts(), listDeployBindings(), listDeployRuns(), listWorkflows(), listTeams()]);
  return (
    <section className="px-8 py-8">
      <h1 className="text-lg font-medium">Deploy scripts</h1>
      <p className="mb-6 mt-1 max-w-xl text-xs text-muted-foreground">Bind a script to a workflow stage or a sprint completion. Deploy runs only when someone presses Deploy.</p>
      <ScriptManager scripts={scripts} bindings={bindings} runs={runs} workflows={workflows} teams={teams} />
    </section>
  );
}
