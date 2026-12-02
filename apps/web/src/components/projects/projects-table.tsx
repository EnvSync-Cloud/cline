import type { ProjectItem } from "@cline/db";
import { cn } from "@cline/ui";
import { CalendarDays } from "lucide-react";
import Link from "next/link";
import { Initials, formatLinearDate } from "@/components/linear/chrome";
import { DiamondGlyph, HEALTH_LABEL, HealthGlyph, MiniSparkline, PriorityGlyph, ProjectGlyph, StatusRing } from "@/components/linear/glyphs";

const GRID = "grid grid-cols-[minmax(240px,1fr)_150px_64px_150px_140px_64px_120px] items-center gap-3";

function dateTone(targetDate: string | null, status: string): string {
  if (!targetDate || status === "completed" || status === "canceled") return "text-muted-foreground";
  const days = (new Date(`${targetDate}T23:59:59`).getTime() - Date.now()) / 86_400_000;
  if (days < 0) return "text-[#eb5757]";
  if (days <= 7) return "text-[#f2994a]";
  return "text-muted-foreground";
}

export function ProjectsTable({ projects }: { projects: ProjectItem[] }) {
  return (
    <div className="overflow-x-auto text-[13px]">
      <div className="min-w-[1000px]">
        <div className={cn(GRID, "h-8 border-b border-border/70 px-4 text-[12px] text-muted-foreground")}>
          <span className="pl-6">Name</span>
          <span>Health</span>
          <span>Priority</span>
          <span>Lead</span>
          <span>Target date</span>
          <span>Issues</span>
          <span>Status</span>
        </div>
        {projects.length === 0 ? <p className="px-10 py-10 text-[13px] text-muted-foreground">No projects</p> : null}
        {projects.map((project) => (
          <Link key={project.id} href={`/projects/${project.id}`} className={cn(GRID, "h-9 border-b border-border/40 px-4 hover:bg-accent/50")}>
            <span className="flex min-w-0 items-center gap-2.5 pl-1">
              <ProjectGlyph icon={project.icon} color={project.color} />
              <span className="truncate font-medium text-foreground">{project.name}</span>
              {project.activeMilestone ? (
                <span className="flex min-w-0 items-center gap-1 text-[12px] text-muted-foreground">
                  <DiamondGlyph />
                  <span className="truncate">{project.activeMilestone}</span>
                </span>
              ) : null}
            </span>
            <span className="flex items-center gap-1.5 text-muted-foreground">
              <HealthGlyph health={project.health} />
              <span className={project.health === "none" ? "" : "text-foreground/90"}>{HEALTH_LABEL[project.health] ?? project.health}</span>
            </span>
            <span className="flex items-center">
              <PriorityGlyph priority={project.priority} />
            </span>
            <span className="flex min-w-0 items-center gap-2">
              {project.leadName ? (
                <>
                  <Initials name={project.leadName} url={project.leadAvatarUrl} size={18} />
                  <span className="truncate text-foreground/90">{project.leadName}</span>
                </>
              ) : null}
            </span>
            <span className={cn("flex items-center gap-1.5", dateTone(project.targetDate, project.status))}>
              {project.targetDate ? (
                <>
                  <CalendarDays className="h-3.5 w-3.5" />
                  <span className="text-foreground/90">{formatLinearDate(project.targetDate, true)}</span>
                </>
              ) : null}
            </span>
            <span className="tabular-nums text-muted-foreground">{project.issueCount}</span>
            <span className="flex items-center gap-1.5 text-muted-foreground">
              <StatusRing category={project.status} percent={project.percentComplete} />
              <span className="w-8 tabular-nums text-foreground/90">{project.percentComplete}%</span>
              <MiniSparkline values={project.sparkline} />
            </span>
          </Link>
        ))}
      </div>
    </div>
  );
}
