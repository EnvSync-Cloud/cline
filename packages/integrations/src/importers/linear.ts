import {
  asArray,
  asRecord,
  csvPick,
  emptyImport,
  mapPriority,
  mapProjectStatus,
  mapWorkflowState,
  numberOf,
  parseCsv,
  personOf,
  relationDirection,
  rememberUser,
  teamKey,
  textOf,
  type NormalizedImport,
} from "@cline/helpers";

function addTeam(doc: NormalizedImport, sourceId: string, name: string, key: string) {
  if (!sourceId || doc.teams.some((team) => team.sourceId === sourceId)) return;
  doc.teams.push({ sourceId, name: name || key || "Imported", key: teamKey(key || name, name) });
}

function labelsOf(value: unknown): string[] {
  return asArray(value)
    .map((label) => (typeof label === "string" ? label : textOf(asRecord(label)?.name)))
    .map((label) => label.trim())
    .filter(Boolean);
}

function consumeIssue(doc: NormalizedImport, raw: unknown, index: number) {
  const row = asRecord(raw);
  if (!row) return;
  const team = asRecord(row.team);
  const teamId = textOf(row.teamId) || textOf(team?.id) || "linear-team";
  const teamName = textOf(team?.name) || textOf(row.teamName) || "Imported";
  const teamKeyRaw = textOf(team?.key) || textOf(row.teamKey) || teamName;
  addTeam(doc, teamId, teamName, teamKeyRaw);
  const project = asRecord(row.project);
  const projectId = textOf(row.projectId) || textOf(project?.id);
  if (projectId) {
    if (!doc.projects.some((item) => item.sourceId === projectId)) {
      doc.projects.push({
        sourceId: projectId,
        name: textOf(project?.name) || textOf(row.projectName) || "Imported project",
        summary: textOf(project?.description) || "",
        teamSourceId: teamId,
        status: mapProjectStatus(project?.state ?? project?.status),
        targetDate: textOf(project?.targetDate) || null,
      });
    }
  }
  const state = asRecord(row.state);
  const identifier = textOf(row.identifier) || textOf(row.key) || `LIN-${index + 1}`;
  const sourceId = textOf(row.id) || identifier;
  const assignee = personOf(row.assignee ?? row.user);
  rememberUser(doc, assignee.email, assignee.name);
  const names = labelsOf(row.labels);
  for (const name of names) {
    if (!doc.labels.some((label) => label.name.toLowerCase() === name.toLowerCase())) doc.labels.push({ sourceId: name.toLowerCase(), name, color: "#5e6ad2" });
  }
  const cycle = asRecord(row.cycle);
  doc.issues.push({
    sourceId,
    key: identifier,
    title: textOf(row.title) || textOf(row.name) || identifier,
    description: typeof row.description === "string" ? row.description : textOf(row.description),
    state: mapWorkflowState({ name: textOf(state?.name) || textOf(row.status), type: textOf(state?.type) }),
    priority: mapPriority(row.priority),
    estimate: numberOf(row.estimate),
    teamSourceId: teamId,
    projectSourceId: projectId,
    parentSourceId: textOf(asRecord(row.parent)?.id) || textOf(row.parentId),
    labelNames: names,
    assigneeEmail: assignee.email,
    assigneeName: assignee.name,
    sprintName: "",
    cycleName: textOf(cycle?.name) || textOf(row.cycleName),
  });
  asArray(row.comments).forEach((comment, commentIndex) => {
    const item = asRecord(comment);
    if (!item) return;
    const author = personOf(item.user ?? item.author);
    rememberUser(doc, author.email, author.name);
    const body = textOf(item.body) || textOf(item.description);
    if (!body) return;
    doc.comments.push({
      sourceId: textOf(item.id) || `${sourceId}:c:${commentIndex}`,
      issueSourceId: textOf(item.issueId) || sourceId,
      body,
      email: author.email,
      name: author.name,
    });
  });
  const relations = [...asArray(row.relations), ...asArray(row.inverseRelations)];
  relations.forEach((relation, relationIndex) => {
    const item = asRecord(relation);
    if (!item) return;
    const other = asRecord(item.relatedIssue) ?? asRecord(item.issue);
    const otherId = textOf(other?.id) || textOf(item.relatedIssueId);
    if (!otherId) return;
    doc.relations.push({
      sourceId: textOf(item.id) || `${sourceId}:r:${relationIndex}`,
      fromSourceId: sourceId,
      toSourceId: otherId,
      direction: relationDirection(textOf(item.type)),
    });
  });
  asArray(row.attachments).forEach((attachment, attachmentIndex) => {
    const item = asRecord(attachment);
    if (!item) return;
    const url = textOf(item.url);
    if (!url) return;
    doc.attachments.push({ sourceId: textOf(item.id) || `${sourceId}:a:${attachmentIndex}`, issueSourceId: sourceId, title: textOf(item.title) || url, url });
  });
}

function fromCsv(text: string): NormalizedImport {
  const doc = emptyImport();
  parseCsv(text).forEach((row, index) => {
    consumeIssue(
      doc,
      {
        id: csvPick(row, ["id"]),
        identifier: csvPick(row, ["identifier", "key"]),
        title: csvPick(row, ["title", "name"]),
        description: csvPick(row, ["description"]),
        status: csvPick(row, ["status", "state"]),
        priority: csvPick(row, ["priority"]),
        estimate: csvPick(row, ["estimate"]),
        team: { id: csvPick(row, ["team id", "team"]) || "linear-team", name: csvPick(row, ["team", "team name"]), key: csvPick(row, ["team key", "team"]) },
        project: { id: csvPick(row, ["project id", "project"]), name: csvPick(row, ["project", "project name"]) },
        labels: csvPick(row, ["labels"]).split(/[|,]/).map((label) => label.trim()).filter(Boolean),
        assignee: { email: csvPick(row, ["assignee email", "assignee"]), name: csvPick(row, ["assignee name"]) },
      },
      index,
    );
  });
  return doc;
}

export function parseLinearExport(text: string): NormalizedImport {
  const trimmed = text.trim();
  if (!trimmed) return emptyImport();
  try {
    const parsed = JSON.parse(trimmed) as unknown;
    const doc = emptyImport();
    const root = asRecord(parsed) ?? {};
    const data = asRecord(root.data) ?? root;
    asArray(data.teams ?? root.teams).forEach((team) => {
      const row = asRecord(team);
      if (!row) return;
      addTeam(doc, textOf(row.id) || textOf(row.key), textOf(row.name), textOf(row.key) || textOf(row.name));
    });
    asArray(data.projects ?? root.projects).forEach((project) => {
      const row = asRecord(project);
      if (!row) return;
      const id = textOf(row.id);
      if (!id || doc.projects.some((item) => item.sourceId === id)) return;
      const teamIds = asArray(row.teamIds).map((item) => textOf(item)).filter(Boolean);
      const team = asRecord(asArray(row.teams)[0]);
      const teamSourceId = teamIds[0] || textOf(team?.id) || doc.teams[0]?.sourceId || null;
      doc.projects.push({
        sourceId: id,
        name: textOf(row.name) || "Imported project",
        summary: textOf(row.description) || textOf(row.content) || "",
        teamSourceId,
        status: mapProjectStatus(row.state ?? row.status),
        targetDate: textOf(row.targetDate) || null,
      });
      asArray(row.projectMilestones ?? row.milestones).forEach((milestone, index) => {
        const item = asRecord(milestone);
        if (!item) return;
        doc.milestones.push({ sourceId: textOf(item.id) || `${id}:m:${index}`, projectSourceId: id, name: textOf(item.name), targetDate: textOf(item.targetDate) || null });
      });
    });
    const issues = asArray(asRecord(data.issues)?.nodes ?? data.issues ?? root.issues);
    if (issues.length === 0) doc.warnings.push({ code: "empty", message: "Linear export did not contain any issues." });
    issues.forEach((issue, index) => consumeIssue(doc, issue, index));
    asArray(data.comments ?? root.comments).forEach((comment, index) => {
      const item = asRecord(comment);
      if (!item) return;
      const author = personOf(item.user);
      rememberUser(doc, author.email, author.name);
      const body = textOf(item.body);
      const issueSourceId = textOf(item.issueId) || textOf(asRecord(item.issue)?.id);
      if (!body || !issueSourceId) return;
      doc.comments.push({ sourceId: textOf(item.id) || `comment:${index}`, issueSourceId, body, email: author.email, name: author.name });
    });
    return doc;
  } catch {
    return fromCsv(text);
  }
}
