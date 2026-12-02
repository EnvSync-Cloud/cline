import type { ProjectItem } from "@cline/db";
import { Avatar, AvatarFallback, AvatarImage, DataTable, HealthBadge, PriorityBars, ProgressRing, Sparkline } from "@cline/ui";

export function ProjectsTable({ projects }: { projects: ProjectItem[] }) {
  return (
    <DataTable columns={["Name", "Health", "Priority", "Lead", "Target", "Issues", "Progress"]}>
      {projects.length === 0 ? (
        <tr>
          <td colSpan={7} className="px-4 py-10 text-sm text-muted-foreground">
            No projects yet.
          </td>
        </tr>
      ) : null}
      {projects.map((project) => (
        <tr key={project.id} className="border-b border-border/70 hover:bg-accent/40">
          <td className="px-4 py-3">
            <a href={`/projects/${project.id}`} className="font-medium hover:underline">
              {project.icon ? <span className="mr-1">{project.icon}</span> : null}
              {project.name}
            </a>
            {project.activeMilestone ? <span className="ml-2 rounded border border-border px-1.5 py-0.5 text-[10px] text-muted-foreground">{project.activeMilestone}</span> : null}
            {project.summary ? <p className="text-xs text-muted-foreground">{project.summary}</p> : null}
          </td>
          <td className="px-4 py-3 text-xs">
            <HealthBadge health={project.health} />
          </td>
          <td className="px-4 py-3">
            <PriorityBars priority={project.priority} />
          </td>
          <td className="px-4 py-3">
            <span className="flex items-center gap-2 text-xs text-muted-foreground">
              <Avatar className="h-5 w-5">
                {project.leadAvatarUrl ? <AvatarImage src={project.leadAvatarUrl} alt="" /> : null}
                <AvatarFallback>{(project.leadName ?? "?").slice(0, 1)}</AvatarFallback>
              </Avatar>
              {project.leadName ?? "—"}
            </span>
          </td>
          <td className="px-4 py-3 text-xs text-muted-foreground">{project.targetDate ?? "—"}</td>
          <td className="px-4 py-3 text-xs text-muted-foreground">
            {project.doneCount}/{project.issueCount}
          </td>
          <td className="px-4 py-3">
            <span className="flex items-center gap-2 text-xs text-muted-foreground">
              <ProgressRing value={project.percentComplete} />
              <Sparkline values={project.sparkline} />
              {project.percentComplete}%
            </span>
          </td>
        </tr>
      ))}
    </DataTable>
  );
}
