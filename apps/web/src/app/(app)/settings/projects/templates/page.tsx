import { ProjectTemplateManager } from "@/components/settings/project-template-manager";
import { getSession } from "@/lib/auth";
import { listProjectStatuses, listProjectTemplates } from "@cline/db";

export const dynamic = "force-dynamic";

export default async function ProjectTemplatesPage() {
  const session = await getSession();
  if (!session) return null;
  const [templates, statuses] = await Promise.all([listProjectTemplates(), listProjectStatuses()]);
  return (
    <section className="px-8 py-8">
      <h1 className="text-lg font-medium">Project templates</h1>
      <p className="mb-6 mt-1 text-xs text-muted-foreground">A template fills the summary, status, priority, and health of a new project.</p>
      <ProjectTemplateManager templates={templates} statuses={statuses} />
    </section>
  );
}
