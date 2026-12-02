import { WorkflowManager } from "@/components/settings/workflow-manager";
import { listBoards, listProjects, listWorkflows } from "@cline/db";

export const dynamic = "force-dynamic";

export default async function WorkflowSettingsPage() {
  const [workflows, projects, boards] = await Promise.all([listWorkflows(), listProjects(), listBoards()]);
  return (
    <section className="px-8 py-8">
      <h1 className="text-lg font-medium">Workflows</h1>
      <p className="mb-6 mt-1 max-w-xl text-xs text-muted-foreground">A board uses its own workflow when one is assigned. Otherwise it uses the project workflow, then the default.</p>
      <WorkflowManager workflows={workflows} projects={projects} boards={boards} />
    </section>
  );
}
