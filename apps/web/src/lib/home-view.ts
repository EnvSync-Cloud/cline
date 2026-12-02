import type { HomeView } from "@cline/config";
import { listTeamsForUser } from "@cline/db";

export async function pathForHomeView(view: HomeView, user: { id: string; role: "admin" | "member" }): Promise<string> {
  if (view === "inbox") return "/inbox";
  if (view === "projects") return "/projects";
  if (view === "docs") return "/docs";
  if (view === "pulse") return "/pulse";
  if (view === "active_team") {
    const teams = await listTeamsForUser(user);
    const team = teams.find((item) => item.depth === 1) ?? teams[0];
    return team ? `/teams/${team.key}/issues` : "/my-issues";
  }
  return "/my-issues";
}