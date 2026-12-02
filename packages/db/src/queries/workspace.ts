import type { WorkflowState } from "@cline/config";
import { and, asc, count, eq, sql } from "drizzle-orm";
import { getDb } from "../client.js";
import { users } from "../schema/auth.js";
import { issues } from "../schema/issues.js";
import { boards, issueViews, projects, teams } from "../schema/workspace.js";
import type { BoardItem, ProjectItem, TeamItem, ViewItem } from "../view.js";

export async function listTeams(): Promise<TeamItem[]> {
  const rows = await getDb().select().from(teams).orderBy(asc(teams.name));
  return rows.map((team) => ({ id: team.id, name: team.name, key: team.key, color: team.color }));
}

export async function listBoards(): Promise<BoardItem[]> {
  const rows = await getDb().select().from(boards).orderBy(asc(boards.rank), asc(boards.name));
  return rows.map((board) => ({ id: board.id, teamId: board.teamId, name: board.name, rank: board.rank }));
}

export async function listProjects(teamId?: string | null): Promise<ProjectItem[]> {
  const db = getDb();
  const lead = users;
  const rows = await db
    .select({
      id: projects.id,
      teamId: projects.teamId,
      teamName: teams.name,
      name: projects.name,
      summary: projects.summary,
      status: projects.status,
      health: projects.health,
      priority: projects.priority,
      leadId: projects.leadId,
      leadName: lead.name,
      leadEmail: lead.email,
      targetDate: projects.targetDate,
    })
    .from(projects)
    .leftJoin(teams, eq(projects.teamId, teams.id))
    .leftJoin(lead, eq(projects.leadId, lead.id))
    .where(teamId ? eq(projects.teamId, teamId) : undefined)
    .orderBy(asc(projects.name));
  const totals = await db
    .select({
      projectId: issues.projectId,
      total: count(),
      done: sql<number>`count(*) filter (where ${issues.state} = 'Done')`,
    })
    .from(issues)
    .groupBy(issues.projectId);
  const byProject = new Map(totals.map((row) => [row.projectId, row]));
  return rows.map((row) => {
    const tally = byProject.get(row.id);
    return {
      id: row.id,
      teamId: row.teamId,
      teamName: row.teamName,
      name: row.name,
      summary: row.summary,
      status: row.status,
      health: row.health,
      priority: row.priority,
      leadId: row.leadId,
      leadName: row.leadName || row.leadEmail,
      targetDate: row.targetDate,
      issueCount: Number(tally?.total ?? 0),
      doneCount: Number(tally?.done ?? 0),
    };
  });
}

export async function listViews(): Promise<ViewItem[]> {
  const rows = await getDb().select().from(issueViews).orderBy(asc(issueViews.name));
  return rows.map((view) => ({
    id: view.id,
    name: view.name,
    boardId: view.boardId,
    teamId: view.teamId,
    projectId: view.projectId,
    assigneeId: view.assigneeId,
    state: view.state,
  }));
}

export async function listTeamIssueCounts(): Promise<Record<string, number>> {
  const rows = await getDb()
    .select({ teamId: issues.teamId, total: count() })
    .from(issues)
    .groupBy(issues.teamId);
  const counts: Record<string, number> = {};
  for (const row of rows) {
    if (row.teamId) counts[row.teamId] = Number(row.total);
  }
  return counts;
}

export async function listWorkspace(teamId?: string | null) {
  const [teamRows, boardRows, projectRows, viewRows, teamCounts] = await Promise.all([
    listTeams(),
    listBoards(),
    listProjects(teamId),
    listViews(),
    listTeamIssueCounts(),
  ]);
  return { teams: teamRows, boards: boardRows, projects: projectRows, views: viewRows, teamCounts };
}

export async function createTeam(input: { name: string; key: string; color?: string }): Promise<TeamItem> {
  const key = input.key.trim().toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6);
  if (!input.name.trim() || key.length < 2) throw new Error("A team needs a name and a short key.");
  const [team] = await getDb()
    .insert(teams)
    .values({ name: input.name.trim(), key, color: input.color || "#5e6ad2" })
    .returning();
  if (!team) throw new Error("Failed to create the team");
  await getDb().insert(boards).values({ teamId: team.id, name: "General", rank: "a0" });
  return { id: team.id, name: team.name, key: team.key, color: team.color };
}

export async function createBoard(input: { name: string; teamId?: string | null }): Promise<BoardItem> {
  const name = input.name.trim();
  if (!name) throw new Error("A board needs a name.");
  const db = getDb();
  let teamId = input.teamId ?? null;
  if (!teamId) {
    const [team] = await db.select({ id: teams.id }).from(teams).orderBy(asc(teams.createdAt)).limit(1);
    teamId = team?.id ?? null;
  }
  const [board] = await db.insert(boards).values({ name, teamId, rank: `a${Date.now()}` }).returning();
  if (!board) throw new Error("Failed to create the board");
  return { id: board.id, teamId: board.teamId, name: board.name, rank: board.rank };
}

export async function createProject(input: {
  name: string;
  summary?: string;
  teamId?: string | null;
  leadId?: string | null;
  status?: string;
  health?: string;
  priority?: string;
  targetDate?: string | null;
}): Promise<ProjectItem> {
  const name = input.name.trim();
  if (!name) throw new Error("A project needs a name.");
  const [project] = await getDb()
    .insert(projects)
    .values({
      name,
      summary: input.summary?.trim() ?? "",
      teamId: input.teamId ?? null,
      leadId: input.leadId ?? null,
      status: input.status || "planned",
      health: input.health || "none",
      priority: input.priority || "none",
      targetDate: input.targetDate || null,
    })
    .returning();
  if (!project) throw new Error("Failed to create the project");
  const [loaded] = await listProjects().then((rows) => rows.filter((row) => row.id === project.id));
  if (!loaded) throw new Error("Failed to load the project");
  return loaded;
}

export async function createView(input: {
  name: string;
  boardId?: string | null;
  teamId?: string | null;
  projectId?: string | null;
  assigneeId?: string | null;
  state?: WorkflowState | null;
  createdBy?: string | null;
}): Promise<ViewItem> {
  const name = input.name.trim();
  if (!name) throw new Error("A view needs a name.");
  const [view] = await getDb()
    .insert(issueViews)
    .values({
      name,
      boardId: input.boardId ?? null,
      teamId: input.teamId ?? null,
      projectId: input.projectId ?? null,
      assigneeId: input.assigneeId ?? null,
      state: input.state ?? null,
      createdBy: input.createdBy ?? null,
    })
    .returning();
  if (!view) throw new Error("Failed to create the view");
  return {
    id: view.id,
    name: view.name,
    boardId: view.boardId,
    teamId: view.teamId,
    projectId: view.projectId,
    assigneeId: view.assigneeId,
    state: view.state,
  };
}

export async function defaultPlacement(): Promise<{ teamId: string | null; boardId: string | null }> {
  const db = getDb();
  const [team] = await db.select({ id: teams.id }).from(teams).where(eq(teams.key, "CLN")).limit(1);
  if (!team) {
    const [fallback] = await db.select({ id: teams.id }).from(teams).orderBy(asc(teams.createdAt)).limit(1);
    if (!fallback) return { teamId: null, boardId: null };
    const [board] = await db.select({ id: boards.id }).from(boards).where(eq(boards.teamId, fallback.id)).orderBy(asc(boards.rank)).limit(1);
    return { teamId: fallback.id, boardId: board?.id ?? null };
  }
  const [board] = await db
    .select({ id: boards.id })
    .from(boards)
    .where(and(eq(boards.teamId, team.id), eq(boards.name, "General")))
    .limit(1);
  return { teamId: team.id, boardId: board?.id ?? null };
}
