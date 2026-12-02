import { statusKind } from "@/components/issues/status-icon";
import type { BoardLabelWithTeam, IssueRow, SubIssue } from "@/components/my-issues/types";
import { displayIssueKey, type EstimateScale } from "@cline/config/constants";
import {
  assertCanReadView,
  getBoardData,
  getTeamByKey,
  getView,
  listExternalLinks,
  listLabels,
  listTeams,
  type BoardData,
  type BoardIssue,
  type TeamItem,
  type ViewItem,
} from "@cline/db";

export type ViewListRow = IssueRow & {
  cycleId: string | null;
  sprintId: string | null;
  releaseId: string | null;
  state: string;
};

export type ViewBoard = Pick<BoardData, "members" | "teams" | "projects" | "workflow" | "cycles"> & {
  labels: BoardLabelWithTeam[];
};

export type ViewDetailData = {
  view: ViewItem;
  userId: string;
  userName: string;
  isAdmin: boolean;
  canEdit: boolean;
  rows: ViewListRow[];
  contextRows: ViewListRow[];
  board: ViewBoard;
  teamScales: Record<string, EstimateScale>;
  teams: TeamItem[];
};

function toRow(
  issue: BoardIssue,
  projects: Map<string, BoardData["projects"][number]>,
  children: Map<string, { done: number; total: number }>,
  subIssues: Map<string, SubIssue[]>,
  prs: Map<string, string>,
  context = false,
): ViewListRow {
  const name = issue.workflowStateName ?? issue.state;
  const project = issue.projectId ? projects.get(issue.projectId) : null;
  const progress = children.get(issue.id);
  return {
    id: issue.id,
    key: displayIssueKey(issue),
    title: issue.title,
    priority: issue.priority,
    statusName: name,
    statusKind: statusKind(name),
    workflowStateId: issue.workflowStateId,
    parentId: issue.parentId,
    labels: issue.labels,
    project: issue.projectId
      ? { id: issue.projectId, name: issue.projectName ?? project?.name ?? "Project", icon: project?.icon ?? null, color: project?.color ?? null }
      : null,
    teamId: issue.teamId,
    dueDate: issue.dueDate,
    estimate: issue.estimate,
    assignee: issue.assigneeId ? { id: issue.assigneeId, name: issue.assigneeName || issue.assigneeEmail || "User" } : null,
    createdAt: issue.createdAt,
    updatedAt: issue.updatedAt,
    childDone: progress?.done ?? 0,
    childTotal: progress?.total ?? 0,
    pr: prs.get(issue.id) ?? null,
    subIssues: subIssues.get(issue.id) ?? [],
    context,
    cycleId: issue.cycleId,
    sprintId: issue.sprintId,
    releaseId: issue.releaseId,
    state: issue.state,
  };
}

export async function loadViewDetail(
  id: string,
  user: { id: string; name: string | null; email: string; role: "admin" | "member" },
): Promise<ViewDetailData | null> {
  const view = await getView(id);
  if (!view) return null;
  try {
    await assertCanReadView(view, user.id, user.role);
  } catch {
    return null;
  }

  const [data, teams] = await Promise.all([getBoardData({ actorId: user.id }), listTeams()]);
  const projects = new Map(data.projects.map((project) => [project.id, project]));

  const children = new Map<string, { done: number; total: number }>();
  for (const issue of data.issues) {
    if (!issue.parentId) continue;
    const entry = children.get(issue.parentId) ?? { done: 0, total: 0 };
    entry.total += 1;
    if (statusKind(issue.workflowStateName ?? issue.state) === "done") entry.done += 1;
    children.set(issue.parentId, entry);
  }

  const subIssues = new Map<string, SubIssue[]>();
  for (const issue of data.issues) {
    if (!issue.parentId) continue;
    const project = issue.projectId ? projects.get(issue.projectId) : null;
    const list = subIssues.get(issue.parentId) ?? [];
    list.push({
      id: issue.id,
      key: displayIssueKey(issue),
      title: issue.title,
      statusName: issue.workflowStateName ?? issue.state,
      priority: issue.priority,
      assignee: issue.assigneeId ? issue.assigneeName || issue.assigneeEmail || "User" : null,
      project: issue.projectId ? { name: issue.projectName ?? project?.name ?? "Project", icon: project?.icon ?? null, color: project?.color ?? null } : null,
    });
    subIssues.set(issue.parentId, list);
  }

  let labels: BoardLabelWithTeam[] = data.labels.map((label) => ({ ...label, teamId: null }));
  try {
    const records = await listLabels();
    if (records.length > 0) labels = records.map((label) => ({ id: label.id, name: label.name, color: label.color, teamId: label.teamId }));
  } catch {
    // Keep board labels.
  }

  const teamScales: Record<string, EstimateScale> = {};
  await Promise.all(
    data.teams.map(async (team) => {
      try {
        const record = await getTeamByKey(team.key);
        teamScales[team.id] = record?.estimateScale ?? "points";
      } catch {
        teamScales[team.id] = "points";
      }
    }),
  );

  const prs = new Map<string, string>();
  try {
    for (const link of await listExternalLinks()) {
      if (link.kind !== "pr" || prs.has(link.issueId)) continue;
      const number = link.externalId.match(/(\d+)\s*$/)?.[1];
      if (number) prs.set(link.issueId, number);
    }
  } catch {
    // GitHub sync tables may not exist yet.
  }

  const rows = data.issues.map((issue) => toRow(issue, projects, children, subIssues, prs));

  return {
    view,
    userId: user.id,
    userName: user.name || user.email,
    isAdmin: user.role === "admin",
    canEdit: user.role === "admin" || view.ownerId === user.id,
    rows,
    contextRows: [],
    board: { members: data.members, teams: data.teams, projects: data.projects, labels, workflow: data.workflow, cycles: data.cycles },
    teamScales,
    teams,
  };
}
