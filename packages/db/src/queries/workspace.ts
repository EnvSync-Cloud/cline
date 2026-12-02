import { and, asc, count, eq, isNull } from "drizzle-orm";
import { getDb } from "../client.js";
import { issues } from "../schema/issues.js";
import { boards, teams } from "../schema/workspace.js";
import type { BoardItem } from "../view.js";
import { listProjects } from "./projects.js";
import { listTeams } from "./teams.js";
import { listViews } from "./views.js";

export { createTeam, listTeams } from "./teams.js";

export async function listBoards(): Promise<BoardItem[]> {
  const rows = await getDb().select().from(boards).orderBy(asc(boards.rank), asc(boards.name));
  return rows.map((board) => ({ id: board.id, teamId: board.teamId, name: board.name, rank: board.rank }));
}

export async function listTeamIssueCounts(): Promise<Record<string, number>> {
  const rows = await getDb()
    .select({ teamId: issues.teamId, total: count() })
    .from(issues)
    .where(isNull(issues.trashedAt))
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
