import { ProjectStatusManager } from "@/components/settings/project-status-manager";
import { getSession } from "@/lib/auth";
import { listProjectStatuses } from "@cline/db";

export const dynamic = "force-dynamic";

export default async function ProjectStatusesPage() {
  const session = await getSession();
  if (!session) return null;
  const statuses = await listProjectStatuses();
  return <ProjectStatusManager statuses={statuses} readOnly={session.user.role !== "admin"} />;
}
