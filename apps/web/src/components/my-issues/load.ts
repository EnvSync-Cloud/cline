import { displayIssueKey, type EstimateScale } from "@cline/config/constants";
import { getBoardData, getTeamByKey, listExternalLinks, listIssueActivity, listLabels, type BoardIssue } from "@cline/db";
import { statusKind } from "@/components/issues/status-icon";
import type { BoardLabelWithTeam, IssueRow, MyIssuesData, MyIssuesTab, SubIssue } from "./types";

const ACTIVITY_SCAN_LIMIT = 200;

async function actedOn(issues: BoardIssue[], userId: string) {
  const created = new Set<string>();
  const acted = new Set<string>();
  const recent = [...issues].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, ACTIVITY_SCAN_LIMIT);
  for (let index = 0; index < recent.length; index += 25) {
    const batch = recent.slice(index, index + 25);
    const feeds = await Promise.all(batch.map((issue) => listIssueActivity(issue.id).catch(() => [])));
    feeds.forEach((feed, offset) => {
      const issue = batch[offset];
      if (!issue) return;
      for (const event of feed) {
        if (event.actorId !== userId) continue;
        acted.add(issue.id);
        if (event.type === "created") created.add(issue.id);
      }
    });
  }
  return { created, acted };
}

export async function loadMyIssues(tab: MyIssuesTab, user: { id: string; name: string | null; email: string }): Promise<MyIssuesData> {
  const data = await getBoardData({ scope: "mine" });
  const all = data.issues;
  const projects = new Map(data.projects.map((project) => [project.id, project]));

  const children = new Map<string, { done: number; total: number }>();
  for (const issue of all) {
    if (!issue.parentId) continue;
    const entry = children.get(issue.parentId) ?? { done: 0, total: 0 };
    entry.total += 1;
    if (statusKind(issue.workflowStateName ?? issue.state) === "done") entry.done += 1;
    children.set(issue.parentId, entry);
  }

  const subIssues = new Map<string, SubIssue[]>();
  for (const issue of all) {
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

  // Workspace + team labels (with their team) for the inline labels popover; fall back to board labels.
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
    // GitHub sync tables may not exist yet. The PR pill simply stays hidden.
  }

  const toRow = (issue: BoardIssue, context = false): IssueRow => {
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
      project: issue.projectId ? { id: issue.projectId, name: issue.projectName ?? project?.name ?? "Project", icon: project?.icon ?? null, color: project?.color ?? null } : null,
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
    };
  };

  let picked: BoardIssue[];
  if (tab === "assigned") {
    picked = all.filter((issue) => issue.assigneeId === user.id);
  } else {
    const { created, acted } = await actedOn(all, user.id);
    if (tab === "created") picked = all.filter((issue) => created.has(issue.id));
    else picked = all.filter((issue) => issue.assigneeId === user.id || created.has(issue.id) || acted.has(issue.id));
  }
  picked.sort((a, b) => (tab === "activity" ? b.updatedAt.localeCompare(a.updatedAt) : a.rank.localeCompare(b.rank)));

  const pickedIds = new Set(picked.map((issue) => issue.id));
  const byId = new Map(all.map((issue) => [issue.id, issue]));
  const contextIds = new Set<string>();
  for (const issue of picked) {
    if (issue.parentId && !pickedIds.has(issue.parentId) && byId.has(issue.parentId)) contextIds.add(issue.parentId);
  }

  return {
    tab,
    userId: user.id,
    userName: user.name || user.email,
    rows: picked.map((issue) => toRow(issue)),
    contextRows: [...contextIds].map((id) => toRow(byId.get(id) as BoardIssue, true)),
    board: { members: data.members, teams: data.teams, projects: data.projects, labels, workflow: data.workflow },
    teamScales,
  };
}
