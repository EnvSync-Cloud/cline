import { GithubSettings } from "@/components/settings/github-settings";
import { getSession } from "@/lib/auth";
import { findUserById, listBoards, listIntegrations, listProjects, listRepos, listTeams } from "@cline/db";
import { notFound } from "next/navigation";

export const dynamic = "force-dynamic";

export default async function GithubIntegrationPage() {
  const session = await getSession();
  if (!session) notFound();
  const [account, integrations, repos, teams, boards, projects] = await Promise.all([findUserById(session.user.id), listIntegrations(), listRepos(), listTeams(), listBoards(), listProjects()]);
  const github = integrations.find((item) => item.provider === "github" && item.scope === "workspace");
  return (
    <section className="px-8 py-8">
      <h1 className="text-lg font-medium">GitHub</h1>
      <p className="mt-2 mb-6 max-w-xl text-sm text-muted-foreground">Map repositories to a team, board, or project. Sync stays off until you enable it on a repo.</p>
      <GithubSettings
        login={account?.githubLogin ?? ""}
        connected={Boolean(github?.hasAccess && github.status === "connected")}
        isAdmin={session.user.role === "admin"}
        repos={repos}
        teams={teams.map((team) => ({ id: team.id, name: team.name }))}
        boards={boards.map((board) => ({ id: board.id, name: board.name }))}
        projects={projects.map((project) => ({ id: project.id, name: project.name }))}
      />
    </section>
  );
}
