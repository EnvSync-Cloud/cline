import type { ProjectItem } from "@cline/db";
import { cn } from "@cline/ui";
import { CalendarDays } from "lucide-react";
import Link from "next/link";
import { Initials, formatLinearDate } from "@/components/linear/chrome";
import { DiamondGlyph, HEALTH_LABEL, HealthGlyph, MiniSparkline, PriorityGlyph, ProjectGlyph, StatusRing } from "@/components/linear/glyphs";
import { projectAccent } from "@/components/projects/project-color";

const GRID = "grid grid-cols-[minmax(240px,1fr)_150px_64px_150px_140px_64px_132px] items-center gap-2";

const HEALTH_PILL: Record<string, string> = {
  on_track: "bg-[#4cb782]/15 text-[#4cb782]",
  at_risk: "bg-[#f2994a]/15 text-[#f2994a]",
  off_track: "bg-[#eb5757]/15 text-[#eb5757]",
};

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
        <div className={cn(GRID, "h-7 border-b border-border/70 px-4 text-[12px] text-muted-foreground")}>
          <span className="pl-6">Name</span>
          <span>Health</span>
          <span>Priority</span>
          <span>Lead</span>
          <span>Target date</span>
          <span>Issues</span>
          <span>Status</span>
        </div>
        {projects.length === 0 ? <p className="px-10 py-10 text-[13px] text-muted-foreground">No projects</p> : null}
        {projects.map((project) => {
          const accent = projectAccent(project.id, project.color, project.icon);
          const healthPill = HEALTH_PILL[project.health];
          const spark = project.sparkline.some((value) => value > 0);
          return (
            <Link key={project.id} href={`/projects/${project.id}`} className={cn(GRID, "h-8 border-b border-border/40 px-4 hover:bg-accent/50")}>
              <span className="flex min-w-0 items-center gap-2 pl-1">
                <ProjectGlyph icon={project.icon} color={accent} />
                <span className="truncate font-medium text-foreground">{project.name}</span>
                {project.activeMilestone ? (
                  <span className="flex min-w-0 items-center gap-1 text-[12px] text-muted-foreground">
                    <DiamondGlyph />
                    <span className="truncate">{project.activeMilestone}</span>
                    {project.activeMilestoneDate ? <span className="shrink-0">· {formatLinearDate(project.activeMilestoneDate)}</span> : null}
                  </span>
                ) : null}
              </span>
              {healthPill ? (
                <span className={cn("inline-flex h-5 w-fit max-w-full items-center gap-1 rounded-full px-1.5 text-[12px] font-medium", healthPill)}>
                  <HealthGlyph health={project.health} size={12} />
                  <span className="truncate">{HEALTH_LABEL[project.health]}</span>
                </span>
              ) : (
                <span className="flex items-center gap-1.5 text-muted-foreground">
                  <HealthGlyph health={project.health} />
                  <span className="truncate">{HEALTH_LABEL[project.health] ?? project.health}</span>
                </span>
              )}
              <span className="flex items-center">
                <PriorityGlyph priority={project.priority} />
              </span>
              <span className="flex min-w-0 items-center gap-1.5">
                {project.leadName ? (
                  <>
                    <Initials name={project.leadName} url={project.leadAvatarUrl} size={16} />
                    <span className="truncate text-foreground/90">{project.leadName}</span>
                  </>
                ) : null}
              </span>
              <span className="flex items-center gap-1.5">
                {project.targetDate ? (
                  <>
                    <CalendarDays className={cn("h-3.5 w-3.5", dateTone(project.targetDate, project.status))} />
                    <span className="text-foreground/90">{formatLinearDate(project.targetDate, true)}</span>
                  </>
                ) : null}
              </span>
              <span className="tabular-nums text-muted-foreground">{project.issueCount}</span>
              <span className="flex items-center gap-1.5 text-muted-foreground">
                <StatusRing category={project.status} percent={project.percentComplete} />
                <span className="w-8 tabular-nums text-foreground/90">{project.percentComplete}%</span>
                {spark ? <MiniSparkline values={project.sparkline} /> : null}
              </span>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
