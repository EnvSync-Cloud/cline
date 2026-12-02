import type { ImportSource } from "@cline/config";
import {
  addIssueResource,
  createIssue,
  createIssueComment,
  createProject,
  createProjectMilestone,
  createSprint,
  createTeam,
  ensureLabel,
  findIssueByExternalKey,
  findUserByEmail,
  getTeamByKey,
  linkIssues,
  listSprints,
  listTeamCycles,
  lookupImport,
  rememberImport,
  setIssueSprint,
  updateIssue,
} from "@cline/db";
import { importFooter, sourceLabel, type ImportStats, type NormalizedImport } from "@cline/helpers";

function bump(map: Record<string, number>, key: string) {
  map[key] = (map[key] ?? 0) + 1;
}

async function mapped(source: ImportSource, sourceType: string, sourceId: string): Promise<string | null> {
  if (!sourceId) return null;
  return lookupImport(source, sourceType, sourceId);
}

async function remember(source: ImportSource, sourceType: string, sourceId: string, table: string, id: string) {
  await rememberImport(source, sourceType, sourceId, table, id);
}

export async function matchImportUsers(doc: NormalizedImport): Promise<Map<string, string>> {
  const matched = new Map<string, string>();
  for (const user of doc.users) {
    if (!user.email) continue;
    const found = await findUserByEmail(user.email);
    if (found && found.status === "active") matched.set(user.email, found.id);
  }
  return matched;
}

export async function applyImport(input: {
  source: ImportSource;
  doc: NormalizedImport;
  actorId: string;
  includeSprints: boolean;
  matched: Map<string, string>;
  stats: ImportStats;
}): Promise<void> {
  const { source, doc, actorId, stats } = input;
  const label = sourceLabel(source);
  const teams = new Map<string, string>();
  for (const team of doc.teams) {
    const existing = await mapped(source, "team", team.sourceId);
    if (existing) {
      teams.set(team.sourceId, existing);
      bump(stats.skipped, "teams");
      continue;
    }
    const byKey = await getTeamByKey(team.key);
    if (byKey) {
      teams.set(team.sourceId, byKey.id);
      await remember(source, "team", team.sourceId, "teams", byKey.id);
      bump(stats.skipped, "teams");
      continue;
    }
    try {
      const created = await createTeam({ name: team.name, key: team.key, createdBy: actorId });
      teams.set(team.sourceId, created.id);
      await remember(source, "team", team.sourceId, "teams", created.id);
      bump(stats.created, "teams");
    } catch (error) {
      const again = await getTeamByKey(team.key);
      if (!again) throw error;
      teams.set(team.sourceId, again.id);
      await remember(source, "team", team.sourceId, "teams", again.id);
      bump(stats.skipped, "teams");
    }
  }

  const projects = new Map<string, string>();
  for (const project of doc.projects) {
    const existing = await mapped(source, "project", project.sourceId);
    if (existing) {
      projects.set(project.sourceId, existing);
      bump(stats.skipped, "projects");
      continue;
    }
    const teamId = project.teamSourceId ? teams.get(project.teamSourceId) ?? null : null;
    const created = await createProject({ name: project.name, summary: project.summary, teamId, status: project.status, targetDate: project.targetDate });
    projects.set(project.sourceId, created.id);
    await remember(source, "project", project.sourceId, "projects", created.id);
    bump(stats.created, "projects");
  }

  for (const milestone of doc.milestones) {
    if (!milestone.name) continue;
    const existing = await mapped(source, "milestone", milestone.sourceId);
    if (existing) {
      bump(stats.skipped, "milestones");
      continue;
    }
    const projectId = projects.get(milestone.projectSourceId);
    if (!projectId) {
      stats.warnings.push({ code: "milestone", message: `Milestone ${milestone.name} has no imported project.` });
      continue;
    }
    const created = await createProjectMilestone({ projectId, name: milestone.name, targetDate: milestone.targetDate });
    await remember(source, "milestone", milestone.sourceId, "project_milestones", created.id);
    bump(stats.created, "milestones");
  }

  const labels = new Map<string, string>();
  for (const item of doc.labels) {
    const existing = await mapped(source, "label", item.sourceId);
    if (existing) {
      labels.set(item.name.toLowerCase(), existing);
      bump(stats.skipped, "labels");
      continue;
    }
    const created = await ensureLabel(item.name, item.color);
    labels.set(item.name.toLowerCase(), created.id);
    await remember(source, "label", item.sourceId, "labels", created.id);
    bump(stats.created, "labels");
  }

  const sprints = new Map<string, string>();
  if (input.includeSprints) {
    for (const sprint of doc.sprints) {
      const existing = await mapped(source, "sprint", sprint.sourceId);
      if (existing) {
        sprints.set(sprint.name.toLowerCase(), existing);
        bump(stats.skipped, "sprints");
        continue;
      }
      const teamId = sprint.teamSourceId ? teams.get(sprint.teamSourceId) ?? null : null;
      const found = (await listSprints({ teamId })).find((item) => item.name.toLowerCase() === sprint.name.toLowerCase());
      if (found) {
        sprints.set(sprint.name.toLowerCase(), found.id);
        await remember(source, "sprint", sprint.sourceId, "sprints", found.id);
        bump(stats.skipped, "sprints");
        continue;
      }
      const created = await createSprint({ name: sprint.name, teamId, createdBy: actorId });
      sprints.set(sprint.name.toLowerCase(), created.id);
      await remember(source, "sprint", sprint.sourceId, "sprints", created.id);
      bump(stats.created, "sprints");
    }
  }

  const issues = new Map<string, string>();
  for (const issue of doc.issues) {
    const externalKey = `${source}:${issue.key || issue.sourceId}`;
    const existing = (await mapped(source, "issue", issue.sourceId)) ?? (await findIssueByExternalKey(externalKey))?.id ?? null;
    if (existing) {
      issues.set(issue.sourceId, existing);
      await remember(source, "issue", issue.sourceId, "issues", existing);
      bump(stats.skipped, "issues");
      continue;
    }
    const teamId = issue.teamSourceId ? teams.get(issue.teamSourceId) ?? null : null;
    const projectId = issue.projectSourceId ? projects.get(issue.projectSourceId) ?? null : null;
    const labelIds = issue.labelNames.map((name) => labels.get(name.toLowerCase())).filter((id): id is string => Boolean(id));
    const assigneeId = issue.assigneeEmail ? input.matched.get(issue.assigneeEmail) ?? null : null;
    let description = issue.description;
    let estimate = issue.estimate != null && Number.isInteger(issue.estimate) ? issue.estimate : null;
    const base = {
      title: issue.title,
      state: issue.state,
      priority: issue.priority,
      description,
      labelIds,
      createdBy: actorId,
      actorId,
      source,
      externalKey,
      teamId,
      projectId,
      assigneeId,
    };
    let created;
    try {
      created = await createIssue({ ...base, estimate });
    } catch (error) {
      if (estimate == null || !(error instanceof Error) || !/estimate/i.test(error.message)) throw error;
      description += `\n\nEstimate ${estimate} was not on this team's scale and was omitted.`;
      created = await createIssue({ ...base, description, estimate: null });
    }
    issues.set(issue.sourceId, created.id);
    await remember(source, "issue", issue.sourceId, "issues", created.id);
    bump(stats.created, "issues");
    if (input.includeSprints && issue.sprintName) {
      const sprintId = sprints.get(issue.sprintName.toLowerCase());
      if (sprintId) await setIssueSprint(created.id, sprintId, actorId).catch(() => undefined);
    }
    if (issue.cycleName && teamId) {
      const cycles = await listTeamCycles(teamId);
      const cycle = cycles.find((item) => item.name.toLowerCase() === issue.cycleName.toLowerCase());
      if (cycle) await updateIssue({ id: created.id, cycleId: cycle.id, actorId }).catch(() => undefined);
      else stats.warnings.push({ code: "cycle", message: `No cycle named ${issue.cycleName} on the imported team.` });
    }
  }

  for (const issue of doc.issues) {
    if (!issue.parentSourceId) continue;
    const id = issues.get(issue.sourceId) ?? (await mapped(source, "issue", issue.sourceId));
    const parentId = issues.get(issue.parentSourceId) ?? (await mapped(source, "issue", issue.parentSourceId));
    if (!id || !parentId) {
      stats.warnings.push({ code: "parent", message: `Parent for ${issue.key} was not in the import.` });
      continue;
    }
    try {
      await updateIssue({ id, parentId, actorId });
    } catch (error) {
      stats.warnings.push({ code: "parent", message: error instanceof Error ? error.message : `Could not set the parent of ${issue.key}.` });
    }
  }

  for (const comment of doc.comments) {
    const existing = await mapped(source, "comment", comment.sourceId);
    if (existing) {
      bump(stats.skipped, "comments");
      continue;
    }
    const issueId = issues.get(comment.issueSourceId) ?? (await mapped(source, "issue", comment.issueSourceId));
    if (!issueId) {
      stats.warnings.push({ code: "comment", message: "A comment referenced an issue that was not imported." });
      continue;
    }
    const authorId = comment.email ? input.matched.get(comment.email) ?? null : null;
    const body = authorId ? comment.body : `${comment.body}${importFooter(label, comment.name, comment.email)}`;
    try {
      const created = await createIssueComment({ issueId, authorId: authorId ?? actorId, body });
      await remember(source, "comment", comment.sourceId, "issue_comments", created.id);
      bump(stats.created, "comments");
    } catch (error) {
      stats.warnings.push({ code: "comment", message: error instanceof Error ? error.message : "Could not import a comment." });
    }
  }

  for (const relation of doc.relations) {
    const existing = await mapped(source, "relation", relation.sourceId);
    if (existing) {
      bump(stats.skipped, "relations");
      continue;
    }
    const fromId = issues.get(relation.fromSourceId) ?? (await mapped(source, "issue", relation.fromSourceId));
    const toId = issues.get(relation.toSourceId) ?? (await mapped(source, "issue", relation.toSourceId));
    if (!fromId || !toId) {
      stats.warnings.push({ code: "relation", message: "A relation referenced an issue that was not imported." });
      continue;
    }
    const blocker = relation.direction === "in-blocks" ? toId : fromId;
    const blocked = relation.direction === "in-blocks" ? fromId : toId;
    try {
      await linkIssues({
        issueId: relation.direction === "related" ? fromId : blocker,
        relatedIssueId: relation.direction === "related" ? toId : blocked,
        type: relation.direction === "related" ? "related" : "blocks",
        actorId,
      });
      await remember(source, "relation", relation.sourceId, "issue_relations", fromId);
      bump(stats.created, "relations");
    } catch (error) {
      const message = error instanceof Error ? error.message : "Could not link issues.";
      if (!/already linked/i.test(message)) stats.warnings.push({ code: "relation", message });
      bump(stats.skipped, "relations");
    }
  }

  for (const attachment of doc.attachments) {
    const existing = await mapped(source, "attachment", attachment.sourceId);
    if (existing) {
      bump(stats.skipped, "attachments");
      continue;
    }
    const issueId = issues.get(attachment.issueSourceId) ?? (await mapped(source, "issue", attachment.issueSourceId));
    if (!issueId || !attachment.url) continue;
    try {
      const created = await addIssueResource({ issueId, kind: "link", title: attachment.title, url: attachment.url, actorId });
      await remember(source, "attachment", attachment.sourceId, "issue_resources", created.id);
      bump(stats.created, "attachments");
    } catch (error) {
      stats.warnings.push({ code: "attachment", message: error instanceof Error ? error.message : "Could not attach a link." });
    }
  }
}
