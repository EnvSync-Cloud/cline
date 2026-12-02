import {
  asArray,
  asRecord,
  countNormalized,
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
import { adfToMarkdown } from "./adf-to-markdown.js";

function addTeam(doc: NormalizedImport, sourceId: string, name: string, key: string) {
  if (!sourceId || doc.teams.some((team) => team.sourceId === sourceId)) return;
  doc.teams.push({ sourceId, name: name || key || "Imported", key: teamKey(key || name, name) });
}

function addProject(doc: NormalizedImport, sourceId: string, name: string, teamSourceId: string) {
  if (!sourceId || doc.projects.some((project) => project.sourceId === sourceId)) return;
  doc.projects.push({ sourceId, name: name || "Imported project", summary: "", teamSourceId, status: "planned", targetDate: null });
}

function addLabel(doc: NormalizedImport, name: string) {
  const label = name.trim();
  if (!label || doc.labels.some((item) => item.name.toLowerCase() === label.toLowerCase())) return;
  doc.labels.push({ sourceId: label.toLowerCase(), name: label, color: "#eb5757" });
}

function consumeIssue(doc: NormalizedImport, raw: unknown, index: number) {
  const row = asRecord(raw);
  if (!row) return;
  const fields = asRecord(row.fields) ?? row;
  const project = asRecord(fields.project);
  const projectId = textOf(project?.id) || textOf(project?.key) || textOf(fields.projectKey) || "jira-project";
  const projectKey = textOf(project?.key) || textOf(fields.projectKey) || projectId;
  const projectName = textOf(project?.name) || textOf(fields.projectName) || projectKey;
  addTeam(doc, projectId, projectName, projectKey);
  addProject(doc, projectId, projectName, projectId);
  const key = textOf(row.key) || textOf(fields.key) || `JIRA-${index + 1}`;
  const sourceId = textOf(row.id) || key;
  const typeName = textOf(asRecord(fields.issuetype)?.name) || textOf(fields.issuetype) || textOf(fields.issueType);
  if (typeName) addLabel(doc, typeName);
  const labels = asArray(fields.labels).map((label) => (typeof label === "string" ? label : textOf(asRecord(label)?.name)));
  for (const label of labels) addLabel(doc, label);
  const status = asRecord(fields.status);
  const category = asRecord(status?.statusCategory);
  const assignee = personOf(fields.assignee);
  rememberUser(doc, assignee.email, assignee.name);
  // Jira sprints map onto Cline cycles (matched by name on the imported team).
  const jiraSprintRaw = fields.sprint ?? fields.customfield_10020;
  const jiraSprint = asRecord(asArray(jiraSprintRaw)[0] ?? jiraSprintRaw);
  const cycleName = textOf(jiraSprint?.name) || (typeof jiraSprintRaw === "string" ? jiraSprintRaw : "");
  const parent = asRecord(fields.parent);
  doc.issues.push({
    sourceId,
    key,
    title: textOf(fields.summary) || textOf(fields.title) || key,
    description: adfToMarkdown(fields.description),
    state: mapWorkflowState({ name: textOf(status?.name) || textOf(fields.status), category: textOf(category?.key) || textOf(category?.name) }),
    priority: mapPriority(asRecord(fields.priority)?.name ?? fields.priority),
    estimate: numberOf(fields.customfield_10016 ?? fields.storyPoints ?? fields.story_points),
    teamSourceId: projectId,
    projectSourceId: projectId,
    parentSourceId: textOf(parent?.id) || textOf(parent?.key),
    labelNames: [typeName, ...labels].map((label) => label.trim()).filter(Boolean),
    assigneeEmail: assignee.email,
    assigneeName: assignee.name,
    cycleName,
  });
  const comments = asArray(asRecord(fields.comment)?.comments ?? fields.comments);
  comments.forEach((comment, commentIndex) => {
    const item = asRecord(comment);
    if (!item) return;
    const author = personOf(item.author ?? item.updateAuthor);
    rememberUser(doc, author.email, author.name);
    const body = adfToMarkdown(item.body);
    if (!body) return;
    doc.comments.push({ sourceId: textOf(item.id) || `${sourceId}:c:${commentIndex}`, issueSourceId: sourceId, body, email: author.email, name: author.name });
  });
  asArray(fields.issuelinks).forEach((link, linkIndex) => {
    const item = asRecord(link);
    if (!item) return;
    const type = asRecord(item.type);
    const outward = asRecord(item.outwardIssue);
    const inward = asRecord(item.inwardIssue);
    if (outward) {
      doc.relations.push({
        sourceId: `${sourceId}:out:${linkIndex}`,
        fromSourceId: sourceId,
        toSourceId: textOf(outward.id) || textOf(outward.key),
        direction: relationDirection(textOf(type?.outward) || textOf(type?.name)),
      });
    }
    if (inward) {
      doc.relations.push({
        sourceId: `${sourceId}:in:${linkIndex}`,
        fromSourceId: sourceId,
        toSourceId: textOf(inward.id) || textOf(inward.key),
        direction: relationDirection(textOf(type?.inward) || "is blocked by"),
      });
    }
  });
  asArray(fields.attachment).forEach((attachment, attachmentIndex) => {
    const item = asRecord(attachment);
    if (!item) return;
    const url = textOf(item.content) || textOf(item.url);
    if (!url) return;
    doc.attachments.push({ sourceId: textOf(item.id) || `${sourceId}:a:${attachmentIndex}`, issueSourceId: sourceId, title: textOf(item.filename) || url, url });
  });
}

function fromCsv(text: string): NormalizedImport {
  const doc = emptyImport();
  parseCsv(text).forEach((row, index) => {
    consumeIssue(doc, {
      key: csvPick(row, ["issue key", "key"]),
      id: csvPick(row, ["issue id", "id"]),
      fields: {
        summary: csvPick(row, ["summary", "title"]),
        description: csvPick(row, ["description"]),
        status: csvPick(row, ["status"]),
        priority: csvPick(row, ["priority"]),
        issuetype: csvPick(row, ["issue type", "issuetype", "type"]),
        labels: csvPick(row, ["labels"]).split(/[|,]/).map((label) => label.trim()).filter(Boolean),
        project: { key: csvPick(row, ["project key", "project"]), name: csvPick(row, ["project name", "project"]) },
        assignee: { emailAddress: csvPick(row, ["assignee email", "assignee"]), displayName: csvPick(row, ["assignee name"]) },
        story_points: csvPick(row, ["story points", "story point", "customfield_10016"]),
        sprint: csvPick(row, ["sprint"]),
      },
    }, index);
  });
  return doc;
}

export function parseJiraExport(text: string): NormalizedImport {
  const trimmed = text.trim();
  if (!trimmed) return emptyImport();
  try {
    const parsed = JSON.parse(trimmed) as unknown;
    const doc = emptyImport();
    const root = asRecord(parsed);
    const issues = Array.isArray(parsed) ? parsed : asArray(root?.issues ?? root?.data);
    asArray(root?.projects).forEach((project) => {
      const row = asRecord(project);
      if (!row) return;
      const id = textOf(row.id) || textOf(row.key);
      const key = textOf(row.key) || id;
      addTeam(doc, id, textOf(row.name) || key, key);
      addProject(doc, id, textOf(row.name) || key, id);
    });
    if (issues.length === 0 && root) doc.warnings.push({ code: "empty", message: "Jira export did not contain any issues." });
    issues.forEach((issue, index) => consumeIssue(doc, issue, index));
    if (doc.issues.length === 0 && countNormalized(doc).issues === 0 && !trimmed.startsWith("{") && !trimmed.startsWith("[")) return fromCsv(text);
    return doc;
  } catch {
    return fromCsv(text);
  }
}
