/**
 * Idempotent end-to-end demo seed: teams, labels, projects, milestones, cycles (+ daily stats), issues,
 * comments, documents, Pulse updates and announcements.
 *
 *   pnpm db:seed:demo
 *
 * Safety: this script only INSERTS. It never updates or deletes existing rows (users, sessions, OAuth apps,
 * real issues). Every record has a deterministic id derived from a stable key, and rows are checked before
 * insert, so a second run changes nothing. Dates are relative to the first run.
 */
import { createHash } from "node:crypto";
import { categoryToLegacyState } from "@cline/config/constants";
import { generateKeyBetween, planCycleWindows, replaceDocumentPlainText } from "@cline/helpers";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { closeDb, getDb } from "./client.js";
import { migrate } from "./migrate.js";
import { ensureUpcomingCycles } from "./queries/cycles.js";
import {
  announcements,
  boards,
  cycleDailyStats,
  cycles,
  docYjsSnapshots,
  docs,
  issueActivity,
  issueComments,
  issueLabels,
  issueProjects,
  issues,
  labels,
  projectDailyStats,
  projectMilestones,
  projectStatuses,
  projectTeams,
  projectUpdates,
  projects,
  teamCycleSettings,
  teamMembers,
  teams,
  users,
  workflowStates,
  workflowTransitions,
  workflows,
  workspaceSettings,
} from "./schema/index.js";
import {
  ANNOUNCEMENTS,
  COMMENTS,
  CYCLE_TEAMS,
  DEMO_USERS,
  DOCS,
  ISSUES,
  LABELS,
  NEW_TEAMS,
  PROJECTS,
  PROJECT_UPDATES,
  WORKFLOW_NAME,
  WORKFLOW_STATES,
  type CycleRef,
  type PersonKey,
} from "./seed-demo-data.js";

const db = getDb();
const DAY = 86_400_000;
const counts = new Map<string, { inserted: number; total: number }>();

function id(key: string): string {
  const hash = createHash("sha1").update(`cline-demo-seed:v1:${key}`).digest();
  hash[6] = ((hash[6] ?? 0) & 0x0f) | 0x50;
  hash[8] = ((hash[8] ?? 0) & 0x3f) | 0x80;
  const hex = hash.subarray(0, 16).toString("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}

function track(entity: string, inserted: number, total: number): void {
  const current = counts.get(entity) ?? { inserted: 0, total: 0 };
  counts.set(entity, { inserted: current.inserted + inserted, total: current.total + total });
}

const startOfToday = (() => {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
})();
const NOW = new Date();
const dayAt = (offset: number, hour = 9, minute = 0): Date => new Date(startOfToday.getTime() + offset * DAY + hour * 3_600_000 + minute * 60_000);
const ymd = (date: Date): string => date.toISOString().slice(0, 10);
const ymdOffset = (offset: number): string => ymd(dayAt(offset));
const capNow = (date: Date): Date => (date.getTime() > NOW.getTime() - 60_000 ? new Date(NOW.getTime() - 60_000) : date);

async function existingIds(table: Parameters<typeof db.select>[0] extends never ? never : any, column: any, ids: string[]): Promise<Set<string>> {
  if (ids.length === 0) return new Set();
  const rows = (await db.select({ id: column }).from(table).where(inArray(column, ids))) as { id: string }[];
  return new Set(rows.map((row) => row.id));
}

async function main(): Promise<void> {
  await migrate();

  // ───────── People ─────────
  const allUsers = await db.select().from(users).orderBy(asc(users.createdAt));
  const demoEmails = new Set(DEMO_USERS.map((user) => user.email));
  const realUsers = allUsers.filter((user) => !demoEmails.has(user.email) && user.status === "active");
  const owner = realUsers.find((user) => user.role === "admin") ?? realUsers[0] ?? null;
  const userIds = DEMO_USERS.map((user) => id(`user:${user.key}`));
  const existingUsers = new Set(allUsers.map((user) => user.id));
  const existingEmails = new Set(allUsers.map((user) => user.email));
  let insertedUsers = 0;
  for (const user of DEMO_USERS) {
    const userId = id(`user:${user.key}`);
    if (existingUsers.has(userId) || existingEmails.has(user.email)) continue;
    await db.insert(users).values({ id: userId, email: user.email, name: user.name, role: "member" }).onConflictDoNothing();
    insertedUsers += 1;
  }
  const demoUserRows = await db.select({ id: users.id, email: users.email }).from(users).where(inArray(users.email, DEMO_USERS.map((user) => user.email)));
  const demoByEmail = new Map(demoUserRows.map((row) => [row.email, row.id]));
  const person = {} as Record<PersonKey, string>;
  for (const user of DEMO_USERS) person[user.key] = demoByEmail.get(user.email) ?? id(`user:${user.key}`);
  person.O = owner?.id ?? person.A;
  track("demo teammates", insertedUsers, userIds.length);
  const everyone = [...new Set([person.O, person.A, person.M, person.S])];

  // ───────── Teams, boards, members ─────────
  const teamRows = await db.select().from(teams);
  const teamByKey = new Map(teamRows.map((team) => [team.key, team]));
  let insertedTeams = 0;
  for (const spec of NEW_TEAMS) {
    if (teamByKey.has(spec.key)) continue;
    const [row] = await db
      .insert(teams)
      .values({ id: id(`team:${spec.key}`), key: spec.key, name: spec.name, color: spec.color, description: spec.description, createdBy: person.O })
      .onConflictDoNothing()
      .returning();
    if (row) {
      teamByKey.set(row.key, row);
      insertedTeams += 1;
    }
  }
  for (const spec of NEW_TEAMS) {
    const team = teamByKey.get(spec.key);
    if (!team) continue;
    const [board] = await db.select({ id: boards.id }).from(boards).where(eq(boards.teamId, team.id)).limit(1);
    if (!board) await db.insert(boards).values({ id: id(`board:${spec.key}`), teamId: team.id, name: "General", rank: "a0" }).onConflictDoNothing();
  }
  track("teams (new)", insertedTeams, NEW_TEAMS.length);
  const demoTeamKeys = ["ENG", "CLN", ...NEW_TEAMS.map((team) => team.key)];
  let memberRows = 0;
  for (const key of demoTeamKeys) {
    const team = teamByKey.get(key);
    if (!team) continue;
    for (const userId of everyone) {
      const role = userId === person.O && NEW_TEAMS.some((item) => item.key === key) ? "lead" : "member";
      const inserted = await db.insert(teamMembers).values({ teamId: team.id, userId, role }).onConflictDoNothing().returning({ userId: teamMembers.userId });
      memberRows += inserted.length;
    }
  }
  track("team memberships", memberRows, demoTeamKeys.length * everyone.length);
  const teamId = (key: string): string => {
    const team = teamByKey.get(key);
    if (!team) throw new Error(`Team ${key} is missing. Run pnpm db:seed first.`);
    return team.id;
  };
  const boardIdByTeam = new Map<string, string>();
  for (const key of demoTeamKeys) {
    const [board] = await db.select({ id: boards.id }).from(boards).where(eq(boards.teamId, teamId(key))).orderBy(asc(boards.rank)).limit(1);
    if (board) boardIdByTeam.set(key, board.id);
  }

  // ───────── Labels ─────────
  const labelRows = await db.select({ id: labels.id, name: labels.name }).from(labels).where(eq(labels.scope, "issue"));
  const labelByName = new Map(labelRows.map((row) => [row.name.toLowerCase(), row.id]));
  let insertedLabels = 0;
  for (const spec of LABELS) {
    if (labelByName.has(spec.name.toLowerCase())) continue;
    const labelId = id(`label:${spec.name}`);
    const inserted = await db.insert(labels).values({ id: labelId, name: spec.name, color: spec.color, description: spec.description, scope: "issue" }).onConflictDoNothing().returning({ id: labels.id });
    if (inserted.length) insertedLabels += 1;
    labelByName.set(spec.name.toLowerCase(), labelId);
  }
  track("labels (new)", insertedLabels, LABELS.length);
  const labelId = (name: string): string => {
    const value = labelByName.get(name.toLowerCase());
    if (!value) throw new Error(`Label ${name} missing`);
    return value;
  };

  // ───────── Workflow with In Review + Canceled (the default workflow keeps its four built-in states) ─────────
  const workflowId = id("workflow:product-delivery");
  const [existingWorkflow] = await db.select({ id: workflows.id }).from(workflows).where(eq(workflows.name, WORKFLOW_NAME)).limit(1);
  const flowId = existingWorkflow?.id ?? workflowId;
  if (!existingWorkflow) await db.insert(workflows).values({ id: flowId, name: WORKFLOW_NAME, scope: "workspace", isDefault: false }).onConflictDoNothing();
  track("workflows", existingWorkflow ? 0 : 1, 1);
  const stateRows = await db.select().from(workflowStates).where(eq(workflowStates.workflowId, flowId));
  const stateByName = new Map(stateRows.map((row) => [row.name, row]));
  let insertedStates = 0;
  for (const [position, spec] of WORKFLOW_STATES.entries()) {
    if (stateByName.has(spec.name)) continue;
    const stateId = id(`wfstate:${spec.name}`);
    const [row] = await db
      .insert(workflowStates)
      .values({ id: stateId, workflowId: flowId, name: spec.name, category: spec.category, color: spec.color, position, isInitial: Boolean(spec.initial), isRelease: false })
      .onConflictDoNothing()
      .returning();
    if (row) {
      stateByName.set(row.name, row);
      insertedStates += 1;
    }
  }
  track("workflow states", insertedStates, WORKFLOW_STATES.length);
  const stateIds = WORKFLOW_STATES.map((spec) => stateByName.get(spec.name)?.id).filter((value): value is string => Boolean(value));
  if (insertedStates > 0) {
    const edges = stateIds.flatMap((from) => stateIds.filter((to) => to !== from).map((to) => ({ workflowId: flowId, fromStateId: from, toStateId: to, name: "" })));
    await db.insert(workflowTransitions).values(edges).onConflictDoNothing();
  }

  // ───────── Projects, project teams, milestones ─────────
  const statusRows = await db.select().from(projectStatuses);
  const startedStatus = statusRows.find((row) => row.category === "started");
  const projectIds = new Map<string, string>();
  const milestoneIds = new Map<string, string>();
  for (const spec of PROJECTS) {
    projectIds.set(spec.key, id(`project:${spec.key}`));
    for (const milestone of spec.milestones) milestoneIds.set(`${spec.key}.${milestone.key}`, id(`milestone:${spec.key}.${milestone.key}`));
  }
  const presentProjects = await existingIds(projects, projects.id, [...projectIds.values()]);
  let insertedProjects = 0;
  for (const spec of PROJECTS) {
    const projectId = projectIds.get(spec.key)!;
    if (presentProjects.has(projectId)) continue;
    await db
      .insert(projects)
      .values({
        id: projectId,
        teamId: teamId(spec.team),
        name: spec.name,
        summary: spec.summary,
        status: "started",
        statusId: startedStatus?.id ?? null,
        health: spec.health,
        priority: spec.priority,
        leadId: person[spec.lead],
        icon: spec.icon,
        color: spec.color,
        startDate: ymdOffset(spec.startOffset),
        targetDate: ymdOffset(spec.targetOffset),
        workflowId: flowId,
        createdAt: dayAt(spec.startOffset),
        updatedAt: dayAt(-1),
      })
      .onConflictDoNothing();
    insertedProjects += 1;
  }
  track("projects", insertedProjects, PROJECTS.length);
  let insertedProjectTeams = 0;
  for (const spec of PROJECTS) {
    for (const key of [spec.team, ...spec.extraTeams]) {
      const rows = await db.insert(projectTeams).values({ projectId: projectIds.get(spec.key)!, teamId: teamId(key) }).onConflictDoNothing().returning({ teamId: projectTeams.teamId });
      insertedProjectTeams += rows.length;
    }
  }
  track("project team links", insertedProjectTeams, PROJECTS.reduce((sum, spec) => sum + 1 + spec.extraTeams.length, 0));
  const milestoneSpecs = PROJECTS.flatMap((spec) => spec.milestones.map((milestone, position) => ({ spec, milestone, position })));
  const presentMilestones = await existingIds(projectMilestones, projectMilestones.id, [...milestoneIds.values()]);
  let insertedMilestones = 0;
  for (const { spec, milestone, position } of milestoneSpecs) {
    const milestoneId = milestoneIds.get(`${spec.key}.${milestone.key}`)!;
    if (presentMilestones.has(milestoneId)) continue;
    await db
      .insert(projectMilestones)
      .values({
        id: milestoneId,
        projectId: projectIds.get(spec.key)!,
        name: milestone.name,
        description: milestone.description,
        targetDate: ymdOffset(milestone.offset),
        position,
        completedAt: milestone.done ? dayAt(milestone.offset, 17) : null,
      })
      .onConflictDoNothing();
    insertedMilestones += 1;
  }
  track("project milestones", insertedMilestones, milestoneSpecs.length);

  // ───────── Cycles: settings, one completed cycle, then active + upcoming from the app's own planner ─────────
  const [settingsRow] = await db.select({ timezone: workspaceSettings.timezone }).from(workspaceSettings).where(eq(workspaceSettings.id, 1)).limit(1);
  const timeZone = settingsRow?.timezone || "UTC";
  let insertedSettings = 0;
  let insertedCompleted = 0;
  let activeCycleTotal = 0;
  const cycleRefs = new Map<string, string>(); // `${team}:${ref}` -> cycle id
  for (const spec of CYCLE_TEAMS) {
    const tid = teamId(spec.key);
    const rows = await db
      .insert(teamCycleSettings)
      .values({ teamId: tid, enabled: true, durationWeeks: spec.durationWeeks, startDay: 1, cooldownWeeks: 0, upcomingCount: 2, autoAddStarted: false, rolloverUnfinished: true })
      .onConflictDoNothing()
      .returning({ teamId: teamCycleSettings.teamId });
    insertedSettings += rows.length;
    const [settings] = await db.select().from(teamCycleSettings).where(eq(teamCycleSettings.teamId, tid)).limit(1);
    if (!settings?.enabled) continue; // Someone configured this team differently. Leave it alone.
    const previous = planCycleWindows({
      now: new Date(Date.now() - settings.durationWeeks * 7 * DAY),
      timeZone,
      startDay: settings.startDay,
      durationWeeks: settings.durationWeeks,
      cooldownWeeks: settings.cooldownWeeks,
      upcomingCount: 0,
    }).windows[0];
    const existing = await db.select().from(cycles).where(eq(cycles.teamId, tid));
    const doneId = id(`cycle:${spec.key}:completed`);
    const match = previous ? existing.find((cycle) => cycle.startsAt && Math.abs(cycle.startsAt.getTime() - previous.startsAt.getTime()) < 60_000) : undefined;
    if (previous && !match) {
      const numbers = existing.map((cycle) => cycle.number ?? 0).filter((value) => value > 0);
      const number = numbers.length === 0 ? 1 : Math.min(...numbers) > 1 ? Math.min(...numbers) - 1 : Math.max(...numbers) + 1;
      await db
        .insert(cycles)
        .values({ id: doneId, name: `Cycle ${number}`, teamId: tid, number, autoGenerated: true, status: "completed", startsAt: previous.startsAt, endsAt: previous.endsAt, completedAt: previous.endsAt })
        .onConflictDoNothing();
      insertedCompleted += 1;
    }
    await ensureUpcomingCycles(tid);
    const teamCycles = await db.select().from(cycles).where(eq(cycles.teamId, tid)).orderBy(asc(cycles.startsAt));
    const completed = teamCycles.find((cycle) => cycle.id === doneId) ?? (previous ? teamCycles.find((cycle) => cycle.startsAt && Math.abs(cycle.startsAt.getTime() - previous.startsAt.getTime()) < 60_000) : undefined);
    const active = teamCycles.find((cycle) => cycle.status === "active");
    const upcoming = teamCycles.filter((cycle) => cycle.status === "upcoming" && cycle.id !== completed?.id);
    if (completed) cycleRefs.set(`${spec.key}:done`, completed.id);
    if (active) cycleRefs.set(`${spec.key}:act`, active.id);
    if (upcoming[0]) cycleRefs.set(`${spec.key}:next`, upcoming[0].id);
    if (upcoming[1]) cycleRefs.set(`${spec.key}:later`, upcoming[1].id);
    activeCycleTotal += 1;
  }
  track("cycle settings (new)", insertedSettings, CYCLE_TEAMS.length);
  track("completed cycles (new)", insertedCompleted, CYCLE_TEAMS.length);
  const seededCycleIds = [...cycleRefs.values()];
  const cycleCountRows = seededCycleIds.length
    ? await db.select({ status: cycles.status, n: sql<number>`count(*)::int` }).from(cycles).where(inArray(cycles.id, seededCycleIds)).groupBy(cycles.status)
    : [];
  void activeCycleTotal;

  // ───────── Issues ─────────
  const issueIds = new Map(ISSUES.map((spec) => [spec.k, id(`issue:${spec.k}`)]));
  const presentIssues = await existingIds(issues, issues.id, [...issueIds.values()]);
  const missingIssues = ISSUES.filter((spec) => !presentIssues.has(issueIds.get(spec.k)!));
  const rankTails = new Map<string, string>();
  for (const legacy of ["Backlog", "Todo", "In Progress", "Done"] as const) {
    const [row] = await db.select({ rank: sql<string>`max(${issues.rank})` }).from(issues).where(eq(issues.state, legacy));
    rankTails.set(legacy, row?.rank ?? "a0");
  }
  let insertedIssues = 0;
  if (missingIssues.length > 0) {
    await db.transaction(async (tx) => {
      for (const spec of missingIssues) {
        const issueId = issueIds.get(spec.k)!;
        const state = stateByName.get(spec.st);
        if (!state) throw new Error(`Workflow state ${spec.st} missing`);
        const legacy = categoryToLegacyState(state.category);
        const rank = generateKeyBetween(rankTails.get(legacy) ?? null, null);
        rankTails.set(legacy, rank);
        const createdAt = dayAt(spec.c, 9 + (insertedIssues % 6), (insertedIssues * 7) % 60);
        const completedAt = state.category === "completed" ? capNow(dayAt(Math.min(spec.due, 0), 16, (insertedIssues * 11) % 50)) : null;
        const canceledAt = state.category === "canceled" ? capNow(dayAt(Math.min(spec.c + 3, 0), 14)) : null;
        const cycleId = spec.cyc === "none" ? null : cycleRefs.get(`${spec.team}:${spec.cyc}`) ?? null;
        const docId = id(`issuedoc:${spec.k}`);
        await tx.insert(docs).values({ id: docId, kind: "issue_description", title: spec.title, rank: "a0", createdBy: person[spec.as ?? "O"], ownerId: person[spec.as ?? "O"], createdAt, updatedAt: createdAt }).onConflictDoNothing();
        const [row] = await tx
          .insert(issues)
          .values({
            id: issueId,
            title: spec.title,
            descriptionDocId: docId,
            state: legacy,
            rank,
            cycleId,
            assigneeId: spec.as ? person[spec.as] : null,
            points: spec.est,
            estimate: spec.est == null ? null : String(spec.est),
            priority: spec.pri,
            description: spec.desc,
            dueDate: ymdOffset(spec.due),
            createdBy: person[spec.as ?? "O"],
            source: "demo-seed",
            externalKey: `demo:${spec.k}`,
            boardId: boardIdByTeam.get(spec.team) ?? null,
            teamId: teamId(spec.team),
            projectId: projectIds.get(spec.proj) ?? null,
            workflowStateId: state.id,
            completedAt,
            canceledAt,
            createdAt,
            updatedAt: completedAt ?? canceledAt ?? capNow(new Date(createdAt.getTime() + 2 * DAY)),
          })
          .returning({ id: issues.id, number: issues.number });
        if (!row) continue;
        // Mirror the app's per-team numbering (CLN keeps the global number).
        if (spec.team === "CLN") {
          await tx.update(teams).set({ issueSeq: sql`GREATEST(${teams.issueSeq}, ${row.number})` }).where(eq(teams.id, teamId(spec.team)));
          await tx.update(issues).set({ teamNumber: row.number }).where(eq(issues.id, issueId));
        } else {
          const [next] = await tx.update(teams).set({ issueSeq: sql`${teams.issueSeq} + 1` }).where(eq(teams.id, teamId(spec.team))).returning({ issueSeq: teams.issueSeq });
          await tx.update(issues).set({ teamNumber: next?.issueSeq ?? 1 }).where(eq(issues.id, issueId));
        }
        const projectId = projectIds.get(spec.proj);
        if (projectId) {
          await tx
            .insert(issueProjects)
            .values({ issueId, projectId, milestoneId: spec.ms ? milestoneIds.get(`${spec.proj}.${spec.ms}`) ?? null : null, isPrimary: true })
            .onConflictDoNothing();
        }
        await tx.insert(issueLabels).values(spec.labels.map((name) => ({ issueId, labelId: labelId(name) }))).onConflictDoNothing();
        await tx
          .insert(issueActivity)
          .values({ id: id(`activity:created:${spec.k}`), issueId, actorId: person[spec.as ?? "O"], type: "created", toValue: { title: spec.title, state: legacy }, createdAt })
          .onConflictDoNothing();
        if (state.category !== "backlog" && state.category !== "unstarted") {
          await tx
            .insert(issueActivity)
            .values({
              id: id(`activity:state:${spec.k}`),
              issueId,
              actorId: person[spec.as ?? "O"],
              type: "state",
              fromValue: { value: "Todo" },
              toValue: { value: legacy, name: spec.st, stateId: state.id },
              createdAt: new Date(createdAt.getTime() + DAY),
            })
            .onConflictDoNothing();
        }
        insertedIssues += 1;
      }
    });
  }
  track("issues", insertedIssues, ISSUES.length);

  // ───────── Comments ─────────
  const commentIds = COMMENTS.map((comment, index) => id(`comment:${index}:${comment.issue}`));
  const presentComments = await existingIds(issueComments, issueComments.id, commentIds);
  let insertedComments = 0;
  for (const [index, comment] of COMMENTS.entries()) {
    const commentId = commentIds[index]!;
    if (presentComments.has(commentId)) continue;
    const issue = ISSUES.find((spec) => spec.k === comment.issue);
    if (!issue) continue;
    const createdAt = capNow(new Date(dayAt(issue.c, 9).getTime() + comment.hoursAfterCreate * 3_600_000));
    await db.insert(issueComments).values({ id: commentId, issueId: issueIds.get(issue.k)!, authorId: person[comment.by], kind: "comment", body: comment.body, createdAt, updatedAt: createdAt }).onConflictDoNothing();
    await db
      .insert(issueActivity)
      .values({ id: id(`activity:comment:${index}`), issueId: issueIds.get(issue.k)!, actorId: person[comment.by], type: "comment", toValue: { commentId, excerpt: comment.body.slice(0, 140), kind: "comment" }, createdAt })
      .onConflictDoNothing();
    insertedComments += 1;
  }
  track("issue comments", insertedComments, COMMENTS.length);

  // ───────── Cycle daily stats (cumulative, matching reconcileCycleStats) ─────────
  const cycleRows = seededCycleIds.length ? await db.select().from(cycles).where(inArray(cycles.id, seededCycleIds)) : [];
  let insertedCycleStats = 0;
  let totalCycleStats = 0;
  for (const cycle of cycleRows) {
    if (cycle.status === "upcoming" || !cycle.startsAt) continue;
    const members = ISSUES.filter((spec) => issueIds.has(spec.k) && cycleRefs.get(`${spec.team}:${spec.cyc}`) === cycle.id);
    if (members.length === 0) continue;
    const legacyOf = (state: string) => categoryToLegacyState(WORKFLOW_STATES.find((item) => item.name === state)?.category ?? "backlog");
    const scopeFinal = members.length;
    const startedFinal = members.filter((spec) => legacyOf(spec.st) === "In Progress" || legacyOf(spec.st) === "Done").length;
    const completedFinal = members.filter((spec) => legacyOf(spec.st) === "Done").length;
    const first = new Date(Date.UTC(cycle.startsAt.getUTCFullYear(), cycle.startsAt.getUTCMonth(), cycle.startsAt.getUTCDate()));
    const lastDate = cycle.status === "completed" && cycle.endsAt ? cycle.endsAt : NOW;
    const last = new Date(Date.UTC(lastDate.getUTCFullYear(), lastDate.getUTCMonth(), lastDate.getUTCDate()));
    const span = Math.max(1, Math.round((last.getTime() - first.getTime()) / DAY));
    const rows: (typeof cycleDailyStats.$inferInsert)[] = [];
    let prev = { scope: 0, started: 0, completed: 0 };
    for (let index = 0; index <= span; index += 1) {
      const progress = index / span;
      const scope = Math.max(prev.scope, Math.min(scopeFinal, Math.round(scopeFinal * (0.7 + 0.3 * Math.min(1, index / 3)))));
      const completed = Math.max(prev.completed, Math.min(completedFinal, Math.round(completedFinal * Math.pow(progress, 1.35))));
      const started = Math.max(completed, prev.started, Math.min(startedFinal, Math.round(startedFinal * Math.pow(progress, 0.75))));
      const row = index === span ? { scope: scopeFinal, started: startedFinal, completed: completedFinal } : { scope, started, completed };
      prev = row;
      rows.push({ cycleId: cycle.id, day: ymd(new Date(first.getTime() + index * DAY)), ...row });
    }
    const inserted = await db.insert(cycleDailyStats).values(rows).onConflictDoNothing().returning({ day: cycleDailyStats.day });
    insertedCycleStats += inserted.length;
    totalCycleStats += rows.length;
  }
  track("cycle_daily_stats rows", insertedCycleStats, totalCycleStats);

  // ───────── Project daily stats for sparklines ─────────
  let insertedProjectStats = 0;
  let totalProjectStats = 0;
  for (const spec of PROJECTS) {
    const members = ISSUES.filter((issue) => issue.proj === spec.key);
    const rows: (typeof projectDailyStats.$inferInsert)[] = [];
    for (let offset = -20; offset <= 0; offset += 1) {
      const scope = members.filter((issue) => issue.c <= offset).length;
      const completedToday = members.filter((issue) => issue.st === "Done" && Math.min(issue.due, 0) === offset).length;
      const started = members.filter((issue) => {
        if (issue.c + 1 > offset) return false;
        if (issue.st === "In Progress" || issue.st === "In Review") return true;
        return issue.st === "Done" && offset < Math.min(issue.due, 0);
      }).length;
      rows.push({ projectId: projectIds.get(spec.key)!, day: ymdOffset(offset), scopeCount: scope, startedCount: started, completedCount: completedToday });
    }
    const inserted = await db.insert(projectDailyStats).values(rows).onConflictDoNothing().returning({ day: projectDailyStats.day });
    insertedProjectStats += inserted.length;
    totalProjectStats += rows.length;
  }
  track("project_daily_stats rows", insertedProjectStats, totalProjectStats);

  // ───────── Documents ─────────
  const docIds = new Map(DOCS.map((spec) => [spec.key, id(`doc:${spec.key}`)]));
  const presentDocs = await existingIds(docs, docs.id, [...docIds.values()]);
  const [tail] = await db.select({ rank: sql<string>`max(${docs.rank})` }).from(docs).where(and(eq(docs.kind, "page"), sql`${docs.folderId} is null`, sql`${docs.parentId} is null`));
  let rank = tail?.rank ?? null;
  let insertedDocs = 0;
  for (const spec of DOCS) {
    const docId = docIds.get(spec.key)!;
    if (presentDocs.has(docId)) continue;
    rank = generateKeyBetween(rank, null);
    const createdAt = dayAt(-spec.daysAgo, 11);
    await db
      .insert(docs)
      .values({
        id: docId,
        kind: "page",
        title: spec.title,
        icon: spec.icon,
        rank,
        teamId: teamId(spec.team),
        projectId: spec.project ? projectIds.get(spec.project) ?? null : null,
        ownerId: person[spec.by],
        createdBy: person[spec.by],
        updatedBy: person[spec.by],
        plainText: spec.body,
        createdAt,
        updatedAt: capNow(new Date(createdAt.getTime() + 2 * DAY)),
      })
      .onConflictDoNothing();
    await db
      .insert(docYjsSnapshots)
      .values({ docId, state: Buffer.from(replaceDocumentPlainText(null, spec.body)), updatedAt: createdAt })
      .onConflictDoNothing();
    insertedDocs += 1;
  }
  track("documents", insertedDocs, DOCS.length);

  // ───────── Pulse (project updates) + announcements ─────────
  const updateIds = new Map(PROJECT_UPDATES.map((spec) => [spec.key, id(`update:${spec.key}`)]));
  const presentUpdates = await existingIds(projectUpdates, projectUpdates.id, [...updateIds.values()]);
  let insertedUpdates = 0;
  for (const spec of PROJECT_UPDATES) {
    const updateId = updateIds.get(spec.key)!;
    if (presentUpdates.has(updateId)) continue;
    await db
      .insert(projectUpdates)
      .values({ id: updateId, projectId: projectIds.get(spec.project)!, authorId: person[spec.by], health: spec.health, bodyMd: spec.body, createdAt: capNow(dayAt(-spec.daysAgo, spec.hour)) })
      .onConflictDoNothing();
    insertedUpdates += 1;
  }
  track("pulse project updates", insertedUpdates, PROJECT_UPDATES.length);
  const announcementIds = new Map(ANNOUNCEMENTS.map((spec) => [spec.key, id(`announcement:${spec.key}`)]));
  const presentAnnouncements = await existingIds(announcements, announcements.id, [...announcementIds.values()]);
  let insertedAnnouncements = 0;
  for (const spec of ANNOUNCEMENTS) {
    const announcementId = announcementIds.get(spec.key)!;
    if (presentAnnouncements.has(announcementId)) continue;
    await db
      .insert(announcements)
      .values({ id: announcementId, scope: spec.scope, teamId: spec.team ? teamId(spec.team) : null, title: spec.title, bodyMd: spec.body, authorId: person[spec.by], pinned: spec.pinned, createdAt: capNow(dayAt(-spec.daysAgo, 10)) })
      .onConflictDoNothing();
    insertedAnnouncements += 1;
  }
  track("announcements", insertedAnnouncements, ANNOUNCEMENTS.length);

  // ───────── Summary ─────────
  console.log("\nDemo seed summary (inserted this run / demo rows present)");
  for (const [entity, value] of counts) console.log(`  ${entity.padEnd(28)} ${String(value.inserted).padStart(4)} / ${value.total}`);
  console.log(`  cycles seeded by status: ${cycleCountRows.map((row) => `${row.status}=${row.n}`).join(", ") || "none"}`);
  const label = (n: number) => (n === 0 ? "nothing changed (idempotent)" : `${n} rows inserted`);
  console.log(`\nTotal inserted this run: ${label([...counts.values()].reduce((sum, value) => sum + value.inserted, 0))}`);
}

main()
  .then(async () => {
    await closeDb();
    process.exit(0);
  })
  .catch(async (error: unknown) => {
    console.error(error);
    await closeDb().catch(() => undefined);
    process.exit(1);
  });
