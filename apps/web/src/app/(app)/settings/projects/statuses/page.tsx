import { ProjectStatusManager } from "@/components/settings/project-status-manager";
import { getSession } from "@/lib/auth";
import { listProjectStatuses } from "@cline/db";

export const dynamic = "force-dynamic";

export default async function ProjectStatusesPage() {
  const session = await getSession();
  if (!session) return null;
  const statuses = await listProjectStatuses();
  return (
    <section className="px-8 py-8">
      <h1 className="text-lg font-medium">Project statuses</h1>
      <p className="mb-6 mt-1 text-xs text-muted-foreground">Backlog, Planned, In Progress, Completed, and Cancelled are the starting set. A status in use cannot be deleted.</p>
      {session.user.role === "admin" ? <ProjectStatusManager statuses={statuses} /> : (
        <ul className="text-sm">
          {statuses.map((status) => (
            <li key={status.id} className="border-b border-border py-2">
              {status.name} <span className="text-xs text-muted-foreground">{status.category}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
