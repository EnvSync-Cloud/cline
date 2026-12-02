import { eq, like } from "drizzle-orm";
import { closeDb, getDb } from "./client.js";
import { migrate } from "./migrate.js";
import { createFolder, setFolderIcon } from "./queries/access.js";
import { createPage, updateDoc } from "./queries/docs.js";
import { createCycle, createIssue, ensureLabel } from "./queries/issues.js";
import { createProject } from "./queries/workspace.js";
import { boards, cycles, folders, issues, projects, teams, users } from "./schema/index.js";
import type { WorkflowState } from "@cline/config";

type SeedIssue = {
  key: string;
  title: string;
  state: WorkflowState;
  points?: number;
  labels?: string[];
  board: "General" | "Product" | "Active";
  project?: string;
  assign?: boolean;
};

const TASKS: SeedIssue[] = [
  { key: "seed:editor-selection", title: "Persist editor selection across reloads", state: "Backlog", points: 2, labels: ["Bug"], board: "General", project: "Editor", assign: true },
  { key: "seed:invite-copy", title: "Rewrite the invite email so the link is obvious", state: "Backlog", labels: ["Polish"], board: "General", project: "Auth" },
  { key: "seed:project-progress", title: "Show project progress on issue cards", state: "Todo", points: 3, labels: ["Feature"], board: "General", project: "Editor", assign: true },
  { key: "seed:shortcut-sheet", title: "Add a keyboard shortcut sheet to the sidebar", state: "Todo", points: 1, labels: ["Docs"], board: "General" },
  { key: "seed:emoji-icons", title: "Page and folder emoji icons", state: "In Progress", points: 2, labels: ["Feature"], board: "General", project: "Editor", assign: true },
  { key: "seed:review-panel", title: "Tighten the document review sidebar", state: "In Progress", points: 2, labels: ["Polish"], board: "General", project: "Editor" },
  { key: "seed:oidc-redirect", title: "OIDC callback uses the registered redirect URI", state: "Done", points: 3, labels: ["Bug"], board: "General", project: "Auth", assign: true },
  { key: "seed:redis-optional", title: "Core writes succeed when Redis is down", state: "Done", points: 2, labels: ["Bug"], board: "General", project: "Auth" },
  { key: "seed:public-snapshot", title: "Public board snapshot omits assignees and points", state: "Todo", points: 2, labels: ["Feature"], board: "Product", project: "Publishing" },
  { key: "seed:mention-menu", title: "Mention menu lists people, docs, and tasks", state: "In Progress", points: 3, labels: ["Feature"], board: "Product", project: "Editor", assign: true },
  { key: "seed:search-fallback", title: "Search falls back to ILIKE without ParadeDB", state: "Backlog", points: 2, labels: ["Bug"], board: "Active", project: "Publishing" },
  { key: "seed:readonly-sync", title: "Viewers connect to sync as read-only", state: "In Progress", points: 3, labels: ["Feature"], board: "Active", project: "Auth", assign: true },
  { key: "seed:audit-log", title: "Audit log rejects updates and deletes", state: "Done", points: 2, labels: ["Feature"], board: "Active", project: "Auth" },
];

const LABEL_COLORS: Record<string, string> = {
  Bug: "#eb5757",
  Feature: "#5e6ad2",
  Docs: "#4cb782",
  Polish: "#f2c94c",
};

export async function seed(): Promise<void> {
  await migrate();
  const db = getDb();
  const [actor] = await db.select({ id: users.id }).from(users).orderBy(users.createdAt).limit(1);
  const actorId = actor?.id ?? null;

  const teamRows = await db.select().from(teams);
  const boardRows = await db.select().from(boards);
  const teamByKey = new Map(teamRows.map((team) => [team.key, team]));
  const boardByName = new Map(boardRows.map((board) => [`${board.teamId}:${board.name}`, board]));

  function boardFor(name: SeedIssue["board"]) {
    const team = name === "Active" ? teamByKey.get("ENG") : teamByKey.get("CLN");
    return team ? boardByName.get(`${team.id}:${name}`) : undefined;
  }

  const projectNames = ["Editor", "Publishing", "Auth"] as const;
  const projectSpecs = {
    Editor: { summary: "BlockSuite pages, mentions, and the writing surface.", status: "started", health: "on_track", priority: "high", targetDate: "2026-12-18", team: "CLN" },
    Publishing: { summary: "Static public snapshots for boards and docs.", status: "planned", health: "none", priority: "medium", targetDate: "2027-01-15", team: "CLN" },
    Auth: { summary: "OIDC login, invites, and session cookies.", status: "completed", health: "on_track", priority: "high", targetDate: "2026-12-02", team: "ENG" },
  };
  const existingProjects = await db.select().from(projects);
  const projectByName = new Map(existingProjects.map((project) => [project.name, project]));
  for (const name of projectNames) {
    if (projectByName.has(name)) continue;
    const spec = projectSpecs[name];
    const created = await createProject({
      name,
      summary: spec.summary,
      teamId: teamByKey.get(spec.team)?.id ?? null,
      leadId: actorId,
      status: spec.status,
      health: spec.health,
      priority: spec.priority,
      targetDate: spec.targetDate,
    });
    projectByName.set(name, { id: created.id } as (typeof existingProjects)[number]);
    console.log(`project ${name}`);
  }

  const labelIds = new Map<string, string>();
  for (const [name, color] of Object.entries(LABEL_COLORS)) {
    const label = await ensureLabel(name, color);
    labelIds.set(name, label.id);
  }

  const [cycle] = await db.select().from(cycles).where(eq(cycles.name, "Cycle 12")).limit(1);
  const cycleId =
    cycle?.id ??
    (
      await createCycle({
        name: "Cycle 12",
        startsAt: "2026-12-01T00:00:00.000Z",
        endsAt: "2026-12-14T00:00:00.000Z",
      })
    ).id;

  const seeded = await db.select({ externalKey: issues.externalKey }).from(issues).where(like(issues.externalKey, "seed:%"));
  const have = new Set(seeded.map((row) => row.externalKey));
  let issueCount = 0;
  for (const task of TASKS) {
    if (have.has(task.key)) continue;
    const board = boardFor(task.board);
    const team = task.board === "Active" ? teamByKey.get("ENG") : teamByKey.get("CLN");
    await createIssue({
      title: task.title,
      state: task.state,
      points: task.points ?? null,
      labelIds: (task.labels ?? []).map((name) => labelIds.get(name)).filter((id): id is string => Boolean(id)),
      boardId: board?.id ?? null,
      teamId: team?.id ?? null,
      projectId: task.project ? projectByName.get(task.project)?.id ?? null : null,
      assigneeId: task.assign ? actorId : null,
      cycleId: task.state === "Done" ? null : cycleId,
      createdBy: actorId,
      source: "seed",
      externalKey: task.key,
    });
    issueCount += 1;
  }
  console.log(`issues inserted ${issueCount}`);

  const [handbook] = await db.select({ id: folders.id }).from(folders).where(eq(folders.name, "Cline handbook")).limit(1);
  if (!handbook) {
    const handbookFolder = await createFolder({ name: "Cline handbook", createdBy: actorId });
    await setFolderIcon(handbookFolder.id, "📚");
    const productFolder = await createFolder({ name: "Product notes", createdBy: actorId });
    await setFolderIcon(productFolder.id, "📦");

    const pages: { title: string; icon: string; folderId: string; parentId?: string | null; body: string }[] = [
      {
        title: "How Cline works",
        icon: "🧭",
        folderId: handbookFolder.id,
        body: "Cline is one workspace. Issues move through Backlog, Todo, In Progress, and Done. Docs are BlockSuite pages synced over Hocuspocus and stored in Postgres.",
      },
      {
        title: "Keyboard shortcuts",
        icon: "⌨️",
        folderId: handbookFolder.id,
        body: "c creates an issue. j and k move the selection. s cycles status. 1 through 4 set Backlog, Todo, In Progress, and Done. Command-K opens search.",
      },
      {
        title: "Publishing",
        icon: "🌐",
        folderId: handbookFolder.id,
        body: "Publish writes a static HTML snapshot. The public page drops assignees, cycle points, and internal labels. It never opens the live Yjs document.",
      },
      {
        title: "Boards, projects, and views",
        icon: "🗂️",
        folderId: productFolder.id,
        body: "A team owns boards. Projects group issues and show progress. A view stores the current board, team, and project filters.",
      },
    ];
    let roadmapParent: string | null = null;
    for (const page of pages) {
      const created = await createPage({ title: page.title, createdBy: actorId, folderId: page.folderId, parentId: page.parentId ?? null });
      await updateDoc({ id: created.id, icon: page.icon, plainText: page.body, updatedBy: actorId });
      if (page.title === "Boards, projects, and views") roadmapParent = created.id;
    }
    if (roadmapParent) {
      const notes = await createPage({ title: "Roadmap notes", createdBy: actorId, folderId: productFolder.id, parentId: roadmapParent });
      await updateDoc({
        id: notes.id,
        icon: "🗺️",
        plainText: "Editor is in progress. Publishing is planned. Auth is done for local OIDC and invites.",
        updatedBy: actorId,
      });
    }
    console.log("docs inserted");
  } else {
    console.log("docs already present");
  }
}

seed()
  .then(async () => {
    await closeDb();
    console.log("seed complete");
    process.exit(0);
  })
  .catch(async (error: unknown) => {
    console.error(error);
    await closeDb().catch(() => undefined);
    process.exit(1);
  });
