import { ProjectForm } from "@/components/workspace/project-form";
import Link from "next/link";
import { getSession } from "@/lib/auth";
import { getBoardData, getPreferences, listProjects, listTeams } from "@cline/db";
import { formatDisplayName } from "@cline/helpers/display-name";

export const dynamic = "force-dynamic";

const HEALTH: Record<string, string> = {
  none: "No updates",
  on_track: "On track",
  at_risk: "At risk",
  off_track: "Off track",
};

export default async function ProjectsPage({ searchParams }: { searchParams: Promise<{ team?: string }> }) {
  const session = await getSession();
  if (!session) return null;
  const { team } = await searchParams;
  const [projects, teams, board, preferences] = await Promise.all([listProjects(team), listTeams(), getBoardData(), getPreferences(session.user.id)]);
  return (
    <section className="min-h-screen">
      <header className="flex h-12 items-center justify-between border-b border-border px-4">
        <h1 className="text-sm font-medium">Projects</h1>
        <ProjectForm teams={teams} members={board.members} />
      </header>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[860px] text-left text-sm">
          <thead className="text-xs text-muted-foreground">
            <tr className="border-b border-border">
              <th className="px-4 py-2 font-medium">Name</th>
              <th className="px-4 py-2 font-medium">Health</th>
              <th className="px-4 py-2 font-medium">Priority</th>
              <th className="px-4 py-2 font-medium">Lead</th>
              <th className="px-4 py-2 font-medium">Target date</th>
              <th className="px-4 py-2 font-medium">Issues</th>
              <th className="px-4 py-2 font-medium">Status</th>
            </tr>
          </thead>
          <tbody>
            {projects.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-4 py-10 text-sm text-muted-foreground">
                  No projects yet. Create one to group issues the way a Linear project does.
                </td>
              </tr>
            ) : null}
            {projects.map((project) => {
              const progress = project.issueCount === 0 ? 0 : Math.round((project.doneCount / project.issueCount) * 100);
              const lead = board.members.find((member) => member.id === project.leadId);
              const leadLabel = lead ? formatDisplayName(lead, preferences.displayNameMode) : project.leadName ? formatDisplayName({ name: project.leadName }, preferences.displayNameMode) : "—";
              return (
                <tr key={project.id} className="border-b border-border/70 hover:bg-accent/40">
                  <td className="px-4 py-3">
                    <a href={`/?project=${project.id}`} className="font-medium hover:underline">
                      {project.name}
                    </a>
                    {project.summary ? <p className="text-xs text-muted-foreground">{project.summary}</p> : null}
                    <Link href={`/projects/${project.id}/docs`} className="text-xs text-muted-foreground hover:text-foreground hover:underline">
                      Documents
                    </Link>
                  </td>
                  <td className="px-4 py-3 text-muted-foreground">{HEALTH[project.health] ?? project.health}</td>
                  <td className="px-4 py-3 capitalize text-muted-foreground">{project.priority === "none" ? "—" : project.priority}</td>
                  <td className="px-4 py-3 text-muted-foreground">{leadLabel}</td>
                  <td className="px-4 py-3 text-muted-foreground">{project.targetDate ?? "—"}</td>
                  <td className="px-4 py-3 text-muted-foreground">{project.issueCount}</td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2 text-xs text-muted-foreground">
                      <span className="h-1.5 w-16 overflow-hidden rounded-full bg-muted">
                        <span className="block h-full bg-primary" style={{ width: `${progress}%` }} />
                      </span>
                      {progress}%
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
