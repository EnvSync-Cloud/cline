import { WorkflowManager } from "@/components/settings/workflow-manager";
import { listBoards, listProjects, listWorkflows } from "@cline/db";

export const dynamic = "force-dynamic";

export default async function WorkflowSettingsPage() {
  const [workflows, projects, boards] = await Promise.all([listWorkflows(), listProjects(), listBoards()]);
  return <WorkflowManager workflows={workflows} projects={projects} boards={boards} />;
}
