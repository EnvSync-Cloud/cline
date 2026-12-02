import { ProjectTemplateManager } from "@/components/settings/project-template-manager";
import { getSession } from "@/lib/auth";
import { listProjectStatuses, listProjectTemplates } from "@cline/db";

export const dynamic = "force-dynamic";

export default async function ProjectTemplatesPage() {
  const session = await getSession();
  if (!session) return null;
  const [templates, statuses] = await Promise.all([listProjectTemplates(), listProjectStatuses()]);
  return <ProjectTemplateManager templates={templates} statuses={statuses} />;
}
