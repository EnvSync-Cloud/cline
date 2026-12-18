import { displayIssueKey, WORKFLOW_STATES, type WorkflowState } from "@cline/config";
import { getDb } from "../client.js";
import type { BoardIssue, CycleItem, ProjectItem } from "../view.js";
import { effectiveDocRole, listVisibleTree } from "./access.js";
import { listTeamCycles } from "./cycles.js";
import { getDocById } from "./docs.js";
import { getIssueDetail } from "./issue-detail.js";
import { listIssues } from "./issues.js";
import { getProject, listProjectUpdates, listProjects, type ProjectUpdateRecord } from "./projects.js";
import { searchWorkspace } from "./search.js";
import { listTeamsForUser } from "./teams.js";

export type AgentViewer = { id: string; role: "admin" | "member"; name?: string | null; email?: string | null };

export type AgentToolResult = { name: string; label: string; data: unknown };

type TeamRef = { id: string; key: string; name: string; color: string };

type Workspace = {
  viewer: AgentViewer;
  teams: TeamRef[];
  teamIds: Set<string> | null;
  issues: BoardIssue[];
  projects: ProjectItem[];
  cycles: CycleItem[];
  updates: ProjectUpdateRecord[];
  docs: { id: string; title: string; updatedAt: string }[];
};

const TEXT_CAP = 24_000;

function str(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

function todayKey() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

function canSeeIssue(issue: BoardIssue, teamIds: Set<string> | null) {
  if (issue.trashedAt) return false;
  if (!teamIds || !issue.teamId) return true;
  return teamIds.has(issue.teamId);
}

function canSeeProject(project: ProjectItem, teamIds: Set<string> | null) {
  if (!teamIds) return true;
  const ids = project.teamIds.length > 0 ? project.teamIds : project.teamId ? [project.teamId] : [];
  if (ids.length === 0) return true;
  return ids.some((id) => teamIds.has(id));
}

function canSeeCycle(cycle: CycleItem, teamIds: Set<string> | null) {
  if (!teamIds || !cycle.teamId) return true;
  return teamIds.has(cycle.teamId);
}

function compactIssue(issue: BoardIssue) {
  return {
    id: issue.id,
    key: displayIssueKey(issue),
    title: issue.title,
    state: issue.workflowStateName || issue.state,
    assignee: issue.assigneeName || issue.assigneeEmail,
    team: issue.teamKey,
    project: issue.projectName,
    dueDate: issue.dueDate,
    priority: issue.priority,
    cycle: issue.cycleName,
  };
}

function isOverdue(issue: BoardIssue) {
  if (!issue.dueDate || issue.state === "Done" || issue.canceledAt) return false;
  return issue.dueDate.slice(0, 10) < todayKey();
}

function canonicalState(value: string | undefined): WorkflowState | "open" | undefined {
  if (!value) return undefined;
  const text = value.trim().toLowerCase().replace(/[_-]+/g, " ");
  if (text === "open" || text === "active" || text === "unfinished") return "open";
  if (text === "backlog") return "Backlog";
  if (text === "todo" || text === "to do") return "Todo";
  if (text === "in progress" || text === "started" || text === "doing") return "In Progress";
  if (text === "done" || text === "completed") return "Done";
  return WORKFLOW_STATES.find((state) => state.toLowerCase() === text);
}

function assigneeMatches(issue: BoardIssue, assignee: string, viewer: AgentViewer) {
  const needle = assignee.toLowerCase();
  if (needle === "me" || needle === "myself" || needle === "current user") return issue.assigneeId === viewer.id;
  if (issue.assigneeId === assignee) return true;
  const name = (issue.assigneeName || "").toLowerCase();
  const email = (issue.assigneeEmail || "").toLowerCase();
  return name === needle || email === needle || (needle.length > 1 && (name.includes(needle) || email.includes(needle)));
}

function teamMatches(issue: BoardIssue, team: string, ws: Workspace) {
  const needle = team.toLowerCase();
  if (issue.teamId === team || (issue.teamKey || "").toLowerCase() === needle || (issue.teamName || "").toLowerCase() === needle) return true;
  const known = ws.teams.find((item) => item.id === team || item.key.toLowerCase() === needle || item.name.toLowerCase() === needle);
  return known ? issue.teamId === known.id : (issue.teamName || "").toLowerCase().includes(needle);
}

function cycleTitle(cycle: CycleItem, teamKey: string | null) {
  const name = cycle.name?.trim() || (cycle.number ? `Cycle ${cycle.number}` : "Cycle");
  if (teamKey && !name.toLowerCase().includes(teamKey.toLowerCase())) return `${teamKey} ${name}`;
  return name;
}

function cycleStats(ws: Workspace, cycle: CycleItem) {
  const rows = ws.issues.filter((issue) => issue.cycleId === cycle.id);
  const done = rows.filter((issue) => issue.state === "Done").length;
  const inProgress = rows.filter((issue) => issue.state === "In Progress").length;
  const total = rows.length;
  const team = ws.teams.find((item) => item.id === cycle.teamId);
  return {
    id: cycle.id,
    name: cycle.name,
    label: cycleTitle(cycle, team?.key ?? null),
    status: cycle.status,
    teamKey: team?.key ?? null,
    teamName: team?.name ?? null,
    startsAt: cycle.startsAt,
    endsAt: cycle.endsAt,
    total,
    done,
    inProgress,
    percent: total ? Math.round((done / total) * 100) : 0,
  };
}

function excerpt(value: string, max = 180) {
  return value.replace(/\s+/g, " ").trim().slice(0, max);
}

async function loadWorkspace(viewer: AgentViewer): Promise<Workspace> {
  const [teamRows, issues, projects, cycles, updates, tree] = await Promise.all([
    listTeamsForUser({ id: viewer.id, role: viewer.role }),
    listIssues().catch(() => [] as BoardIssue[]),
    listProjects().catch(() => [] as ProjectItem[]),
    listTeamCycles().catch(() => [] as CycleItem[]),
    listProjectUpdates().catch(() => [] as ProjectUpdateRecord[]),
    listVisibleTree(viewer.id).catch(() => ({ docs: [], folders: [] })),
  ]);
  const teams = teamRows.filter((team) => !team.archivedAt).map((team) => ({ id: team.id, key: team.key, name: team.name, color: team.color }));
  const teamIds = viewer.role === "admin" ? null : new Set(teams.map((team) => team.id));
  const visibleProjects = projects.filter((project) => canSeeProject(project, teamIds));
  const projectIds = new Set(visibleProjects.map((project) => project.id));
  return {
    viewer,
    teams,
    teamIds,
    issues: issues.filter((issue) => canSeeIssue(issue, teamIds)),
    projects: visibleProjects,
    cycles: cycles.filter((cycle) => canSeeCycle(cycle, teamIds)),
    updates: updates.filter((update) => projectIds.has(update.projectId)),
    docs: tree.docs
      .map((doc) => ({ id: doc.id, title: doc.title, updatedAt: doc.updatedAt }))
      .sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1)),
  };
}

function issueLine(issue: ReturnType<typeof compactIssue>) {
  const bits = [issue.key, issue.title, issue.state];
  if (issue.assignee) bits.push(issue.assignee);
  if (issue.dueDate) bits.push(`due ${issue.dueDate.slice(0, 10)}`);
  return bits.join(" · ");
}

export async function buildAgentWorkspaceSnapshot(viewer: AgentViewer) {
  const ws = await loadWorkspace(viewer);
  const myOpen = ws.issues
    .filter((issue) => issue.assigneeId === viewer.id && issue.state !== "Done" && !issue.canceledAt)
    .sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1));
  const overdue = ws.issues.filter(isOverdue).sort((a, b) => (a.dueDate || "").localeCompare(b.dueDate || ""));
  const active = ws.cycles.filter((cycle) => cycle.status === "active").map((cycle) => cycleStats(ws, cycle));
  const updates = ws.updates.slice(0, 8).map((update) => {
    const project = ws.projects.find((item) => item.id === update.projectId);
    return { project: project?.name || "Project", health: update.health, createdAt: update.createdAt, excerpt: excerpt(update.bodyMd) };
  });
  const docs = ws.docs.slice(0, 12);
  const who = viewer.name?.trim() || viewer.email || "you";
  const sections = [
    `Workspace snapshot for ${who}.`,
    `Teams: ${ws.teams.map((team) => team.key).join(", ") || "none"}.`,
    `My open issues (${myOpen.length}):`,
    myOpen.slice(0, 12).map((issue) => `- ${issueLine(compactIssue(issue))}`).join("\n") || "- none",
    `Overdue issues (${overdue.length}):`,
    overdue.slice(0, 12).map((issue) => `- ${issueLine(compactIssue(issue))}`).join("\n") || "- none",
    `Active cycles (${active.length}):`,
    active.slice(0, 8).map((cycle) => `- ${cycle.label} · ${cycle.done}/${cycle.total} done (${cycle.percent}%)`).join("\n") || "- none",
    "Recent project updates:",
    updates.map((update) => `- ${update.project} · ${update.health} · ${update.createdAt.slice(0, 10)} · ${update.excerpt}`).join("\n") || "- none",
    "Recent documents:",
    docs.map((doc) => `- ${doc.title}`).join("\n") || "- none",
  ];
  let text = sections.join("\n");
  if (text.length > TEXT_CAP) text = `${text.slice(0, TEXT_CAP)}\n…`;
  return {
    generatedAt: new Date().toISOString(),
    text,
    myOpenIssues: myOpen.slice(0, 12).map(compactIssue),
    overdueIssues: overdue.slice(0, 12).map(compactIssue),
    activeCycles: active.slice(0, 8),
    recentUpdates: updates,
    recentDocs: docs,
  };
}

async function searchIssues(ws: Workspace, args: Record<string, unknown>) {
  const text = str(args.text) ?? str(args.query);
  const state = canonicalState(str(args.state));
  const assignee = str(args.assignee);
  const team = str(args.team);
  const overdue = args.overdue === true || args.overdue === "true";
  let rows = ws.issues;
  if (text) {
    const needle = text.toLowerCase();
    let ids = new Set<string>();
    try {
      const hits = await searchWorkspace(text, ws.viewer.id);
      ids = new Set(hits.filter((hit) => hit.kind === "issue").map((hit) => hit.id));
    } catch {
      ids = new Set();
    }
    rows = rows.filter((issue) => {
      const key = displayIssueKey(issue).toLowerCase();
      return ids.has(issue.id) || issue.title.toLowerCase().includes(needle) || key.includes(needle);
    });
  }
  if (state === "open") rows = rows.filter((issue) => issue.state !== "Done" && !issue.canceledAt);
  else if (state) rows = rows.filter((issue) => issue.state === state || (issue.workflowStateName || "").toLowerCase() === state.toLowerCase());
  if (assignee) rows = rows.filter((issue) => assigneeMatches(issue, assignee, ws.viewer));
  if (team) rows = rows.filter((issue) => teamMatches(issue, team, ws));
  if (overdue) rows = rows.filter(isOverdue);
  const total = rows.length;
  return { label: `Searched issues · ${total} result${total === 1 ? "" : "s"}`, data: { total, issues: rows.slice(0, 25).map(compactIssue) } };
}

async function readIssue(ws: Workspace, args: Record<string, unknown>) {
  const ref = str(args.id) ?? str(args.key) ?? str(args.issue);
  if (!ref) return { label: "Read issue · missing id", data: { error: "Pass an issue id or key." } };
  const detail = await getIssueDetail(ref);
  if (!detail || !canSeeIssue(detail.issue, ws.teamIds)) return { label: "Read issue · not found", data: { error: "Issue not found." } };
  const comments = detail.feed
    .filter((item) => item.comment)
    .slice(-8)
    .map((item) => ({
      author: item.comment?.authorName || item.comment?.authorEmail || item.comment?.authorAppName || "Someone",
      body: (item.comment?.body || "").slice(0, 500),
      createdAt: item.comment?.createdAt ?? item.createdAt,
    }));
  return {
    label: `Read issue ${displayIssueKey(detail.issue)}`,
    data: {
      ...compactIssue(detail.issue),
      description: detail.issue.description.slice(0, 2000),
      descriptionTruncated: detail.issue.description.length > 2000,
      comments,
    },
  };
}

function listProjectsTool(ws: Workspace) {
  const projects = ws.projects.slice(0, 40).map((project) => ({
    id: project.id,
    name: project.name,
    status: project.statusName || project.status,
    health: project.health,
    lead: project.leadName,
    targetDate: project.targetDate,
    percentComplete: project.percentComplete,
    issueCount: project.issueCount,
    activeMilestone: project.activeMilestone,
  }));
  return { label: `Listed projects · ${ws.projects.length}`, data: { total: ws.projects.length, projects } };
}

async function readProject(ws: Workspace, args: Record<string, unknown>) {
  const id = str(args.id);
  const name = (str(args.name) ?? str(args.project) ?? "").toLowerCase();
  const project = ws.projects.find((item) => item.id === id) ?? ws.projects.find((item) => item.name.toLowerCase() === name) ?? (name ? ws.projects.find((item) => item.name.toLowerCase().includes(name)) : undefined);
  if (!project) return { label: "Read project · not found", data: { error: "Project not found." } };
  const detail = await getProject(project.id);
  return {
    label: `Read project ${project.name}`,
    data: {
      id: project.id,
      name: project.name,
      summary: project.summary.slice(0, 500),
      status: project.statusName || project.status,
      health: project.health,
      percentComplete: project.percentComplete,
      lead: project.leadName,
      targetDate: project.targetDate,
      milestones: (detail?.milestones ?? []).slice(0, 12).map((milestone) => ({ name: milestone.name, targetDate: milestone.targetDate, completedAt: milestone.completedAt })),
      updates: (detail?.updates ?? []).slice(0, 5).map((update) => ({ health: update.health, createdAt: update.createdAt, excerpt: excerpt(update.bodyMd, 400) })),
    },
  };
}

function listCyclesTool(ws: Workspace) {
  const cycles = ws.cycles.slice(0, 40).map((cycle) => cycleStats(ws, cycle));
  return { label: `Listed cycles · ${ws.cycles.length}`, data: { total: ws.cycles.length, cycles } };
}

function activeCycles(ws: Workspace, args: Record<string, unknown>) {
  const team = str(args.team);
  let rows = ws.cycles.filter((cycle) => cycle.status === "active").map((cycle) => cycleStats(ws, cycle));
  if (team) {
    const needle = team.toLowerCase();
    rows = rows.filter((cycle) => cycle.teamKey?.toLowerCase() === needle || cycle.teamName?.toLowerCase() === needle || cycle.id === team || (cycle.teamName || "").toLowerCase().includes(needle));
  }
  const label = rows.length === 1 ? `Read cycle ${rows[0]?.label}` : `Read active cycles · ${rows.length}`;
  return { label, data: { total: rows.length, cycles: rows.slice(0, 8) } };
}

async function searchDocs(ws: Workspace, args: Record<string, unknown>) {
  const text = str(args.text) ?? str(args.query);
  if (!text) {
    const docs = ws.docs.slice(0, 15);
    return { label: `Searched docs · ${docs.length} result${docs.length === 1 ? "" : "s"}`, data: { total: docs.length, docs } };
  }
  let hits: { id: string; title: string; snippet: string }[] = [];
  try {
    hits = (await searchWorkspace(text, ws.viewer.id)).filter((hit) => hit.kind === "doc").map((hit) => ({ id: hit.id, title: hit.title, snippet: hit.snippet }));
  } catch {
    hits = [];
  }
  if (hits.length === 0) {
    const needle = text.toLowerCase();
    hits = ws.docs.filter((doc) => doc.title.toLowerCase().includes(needle)).slice(0, 15).map((doc) => ({ id: doc.id, title: doc.title, snippet: "" }));
  }
  const total = hits.length;
  return { label: `Searched docs · ${total} result${total === 1 ? "" : "s"}`, data: { total, docs: hits.slice(0, 15) } };
}

async function readDoc(ws: Workspace, args: Record<string, unknown>) {
  const title = str(args.title) ?? str(args.query);
  let docId = str(args.id);
  if (!docId && title) {
    const needle = title.toLowerCase();
    docId = ws.docs.find((doc) => doc.title.toLowerCase() === needle)?.id ?? ws.docs.find((doc) => doc.title.toLowerCase().includes(needle))?.id;
  }
  if (!docId) return { label: "Read doc · not found", data: { error: "Document not found." } };
  const role = await effectiveDocRole(docId, ws.viewer.id);
  if (!role) return { label: "Read doc · not found", data: { error: "Document not found." } };
  const doc = await getDocById(docId);
  if (!doc || doc.kind !== "page") return { label: "Read doc · not found", data: { error: "Document not found." } };
  return {
    label: `Read doc ${doc.title}`,
    data: { id: doc.id, title: doc.title, updatedAt: doc.updatedAt, plainText: doc.plainText.slice(0, 6000), truncated: doc.plainText.length > 6000 },
  };
}

function myIssues(ws: Workspace) {
  const rows = ws.issues
    .filter((issue) => issue.assigneeId === ws.viewer.id && issue.state !== "Done" && !issue.canceledAt)
    .sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1));
  return { label: `Read my issues · ${rows.length}`, data: { total: rows.length, issues: rows.slice(0, 25).map(compactIssue) } };
}

export async function agentContextText(viewer: AgentViewer, context: { kind: string; id: string }): Promise<string> {
  const ws = await loadWorkspace(viewer);
  if (context.kind === "issue") {
    const issue = ws.issues.find((item) => item.id === context.id);
    if (!issue) return "The issue in context is not visible to this person.";
    const detail = await getIssueDetail(issue.id, viewer.id);
    const description = detail?.issue.description?.replace(/\s+/g, " ").trim().slice(0, 1500) ?? "";
    return [`Context is issue ${displayIssueKey(issue)}: ${issue.title}.`, `State: ${issue.workflowStateName || issue.state}.`, description ? `Description: ${description}` : ""].filter(Boolean).join(" ");
  }
  if (context.kind === "doc") {
    const visible = ws.docs.some((doc) => doc.id === context.id);
    if (!visible) return "The document in context is not visible to this person.";
    const doc = await getDocById(context.id);
    if (!doc) return "The document in context was not found.";
    return `Context is document ${doc.title}. ${doc.plainText.replace(/\s+/g, " ").trim().slice(0, 2000)}`;
  }
  if (context.kind === "release") {
    const { getRelease } = await import("./releases.js");
    const { getReleaseGate } = await import("./release-gate.js");
    const release = await getRelease(context.id);
    if (!release) return "The release in context was not found.";
    const gate = await getReleaseGate(release.id);
    const blockers = gate.blockers.map((blocker) => blocker.label).slice(0, 8).join("; ");
    return [`Context is release ${release.version || release.name}.`, `Ready: ${gate.ready ? "yes" : "no"}.`, blockers ? `Blockers: ${blockers}.` : "", release.notesMd ? `Draft notes: ${release.notesMd.slice(0, 1500)}` : ""].filter(Boolean).join(" ");
  }
  if (context.kind === "roadmap") {
    const { listRoadmapItems, listRoadmapViews, roadmapItemVisible } = await import("./roadmap.js");
    const views = await listRoadmapViews();
    const view = views.find((item) => item.id === context.id) ?? null;
    const items = (await listRoadmapItems()).filter((item) => (view ? roadmapItemVisible(item, view) : true)).slice(0, 30);
    const lines = items.map((item) => `${item.title}${item.key ? ` (${item.key})` : ""} · ${item.column}${item.quarter ? ` · ${item.quarter}` : ""}`);
    return [`Context is the private roadmap${view ? ` view ${view.name}` : ""}.`, ...lines].join("\n");
  }
  return "";
}

export async function playbookContext(viewer: AgentViewer, includeBodies: boolean): Promise<string> {
  const { docs } = await import("../schema/docs.js");
  const { and, eq, sql } = await import("drizzle-orm");
  const rows = await getDb()
    .select({ id: docs.id, title: docs.title, plainText: docs.plainText })
    .from(docs)
    .where(and(eq(docs.kind, "page"), sql`${docs.properties}->>'playbook' = 'true'`))
    .limit(12);
  const visible = [];
  for (const row of rows) {
    if (await effectiveDocRole(row.id, viewer.id)) visible.push(row);
  }
  if (visible.length === 0) return "";
  if (!includeBodies) return `Playbooks: ${visible.map((doc) => doc.title).join(", ")}.`;
  return ["Playbook documents:", ...visible.map((doc) => `# ${doc.title}\n${doc.plainText.slice(0, 1500)}`)].join("\n\n");
}

export async function runAgentTool(viewer: AgentViewer, name: string, args: unknown): Promise<AgentToolResult> {
  const input = (args && typeof args === "object" && !Array.isArray(args) ? args : {}) as Record<string, unknown>;
  const ws = await loadWorkspace(viewer);
  const result = await (async () => {
    if (name === "search_issues") return searchIssues(ws, input);
    if (name === "get_issue") return readIssue(ws, input);
    if (name === "list_projects") return listProjectsTool(ws);
    if (name === "get_project") return readProject(ws, input);
    if (name === "list_cycles") return listCyclesTool(ws);
    if (name === "get_active_cycle") return activeCycles(ws, input);
    if (name === "search_docs") return searchDocs(ws, input);
    if (name === "get_doc") return readDoc(ws, input);
    if (name === "list_teams") return { label: `Listed teams · ${ws.teams.length}`, data: { teams: ws.teams } };
    if (name === "my_issues") return myIssues(ws);
    return { label: "Unknown tool", data: { error: `Unknown tool: ${name}` } };
  })();
  return { name, ...result };
}
