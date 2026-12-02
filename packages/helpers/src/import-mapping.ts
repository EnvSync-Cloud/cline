import type { ImportMode, ImportSource, WorkflowState } from "@cline/config";

export type ImportWarning = { code: string; message: string };

export type ImportStats = {
  mode: ImportMode;
  wrote: boolean;
  counts: Record<string, number>;
  created: Record<string, number>;
  skipped: Record<string, number>;
  users: { email: string; name: string; matched: boolean }[];
  warnings: ImportWarning[];
};

export type NormalizedTeam = { sourceId: string; name: string; key: string };
export type NormalizedProject = {
  sourceId: string;
  name: string;
  summary: string;
  teamSourceId: string | null;
  status: "backlog" | "planned" | "started" | "completed" | "canceled";
  targetDate: string | null;
};
export type NormalizedIssue = {
  sourceId: string;
  key: string;
  title: string;
  description: string;
  state: WorkflowState;
  priority: string;
  estimate: number | null;
  teamSourceId: string | null;
  projectSourceId: string | null;
  parentSourceId: string | null;
  labelNames: string[];
  assigneeEmail: string;
  assigneeName: string;
  sprintName: string;
  cycleName: string;
};
export type NormalizedImport = {
  teams: NormalizedTeam[];
  projects: NormalizedProject[];
  milestones: { sourceId: string; projectSourceId: string; name: string; targetDate: string | null }[];
  labels: { sourceId: string; name: string; color: string }[];
  issues: NormalizedIssue[];
  comments: { sourceId: string; issueSourceId: string; body: string; email: string; name: string }[];
  relations: { sourceId: string; fromSourceId: string; toSourceId: string; direction: "out-blocks" | "in-blocks" | "related" }[];
  attachments: { sourceId: string; issueSourceId: string; title: string; url: string }[];
  sprints: { sourceId: string; name: string; teamSourceId: string | null }[];
  users: { email: string; name: string }[];
  warnings: ImportWarning[];
};

export function emptyImport(): NormalizedImport {
  return {
    teams: [],
    projects: [],
    milestones: [],
    labels: [],
    issues: [],
    comments: [],
    relations: [],
    attachments: [],
    sprints: [],
    users: [],
    warnings: [],
  };
}

export function countNormalized(doc: NormalizedImport): Record<string, number> {
  return {
    teams: doc.teams.length,
    projects: doc.projects.length,
    milestones: doc.milestones.length,
    labels: doc.labels.length,
    issues: doc.issues.length,
    comments: doc.comments.length,
    relations: doc.relations.length,
    attachments: doc.attachments.length,
    sprints: doc.sprints.length,
    users: doc.users.length,
  };
}

export function mapWorkflowState(input: { name?: string; type?: string; category?: string }): WorkflowState {
  const type = `${input.type ?? ""} ${input.category ?? ""}`.toLowerCase();
  const name = (input.name ?? "").toLowerCase();
  if (/(cancel)/.test(type) || name.includes("cancel")) return "Done";
  if (type.includes("unstarted") || /(todo|to do)/.test(name)) return "Todo";
  if (/(complete|done)/.test(type) || /(done|complete|closed|resolved)/.test(name)) return "Done";
  if (/(started|indeterminate|progress)/.test(type) || /(progress|doing|started)/.test(name)) return "In Progress";
  return "Backlog";
}

export function mapPriority(value: unknown): string {
  if (typeof value === "number") {
    if (value === 1) return "urgent";
    if (value === 2) return "high";
    if (value === 3) return "medium";
    if (value === 4) return "low";
    return "none";
  }
  const name = String(value ?? "").toLowerCase();
  if (/(urgent|highest|blocker|critical)/.test(name)) return "urgent";
  if (name.includes("high")) return "high";
  if (/(medium|normal)/.test(name)) return "medium";
  if (name.includes("low")) return "low";
  return "none";
}

export function mapProjectStatus(value: unknown): NormalizedProject["status"] {
  const name = String(value ?? "").toLowerCase();
  if (name.includes("cancel")) return "canceled";
  if (/(complete|done)/.test(name)) return "completed";
  if (/(progress|started|active)/.test(name)) return "started";
  if (name.includes("backlog")) return "backlog";
  return "planned";
}

export function relationDirection(name: string): "out-blocks" | "in-blocks" | "related" {
  const value = name.toLowerCase();
  if (value.includes("blocked by") || value.includes("blocked_by") || value === "blockedby") return "in-blocks";
  if (value.includes("block")) return "out-blocks";
  return "related";
}

export function teamKey(raw: string, name: string): string {
  const clean = (value: string) => value.toUpperCase().replace(/[^A-Z0-9]/g, "");
  const preferred = clean(raw).slice(0, 6);
  const fallback = clean(name);
  if (/^[A-Z][A-Z0-9]{1,5}$/.test(preferred)) return preferred;
  const fromName = fallback.slice(0, 6);
  if (/^[A-Z][A-Z0-9]{1,5}$/.test(fromName)) return fromName;
  const padded = `T${fallback}`.replace(/[^A-Z0-9]/g, "").slice(0, 6);
  return /^[A-Z][A-Z0-9]{1,5}$/.test(padded) ? padded : "IMP";
}

export function importFooter(source: "Jira" | "Linear", name: string, email: string): string {
  const who = [name, email ? `<${email}>` : ""].filter(Boolean).join(" ");
  if (!who) return "";
  return `\n\n— Imported from ${source} as ${who}`;
}

export function parseCsv(text: string): Record<string, string>[] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  const src = text.replace(/^\uFEFF/, "");
  for (let index = 0; index < src.length; index += 1) {
    const ch = src[index] ?? "";
    if (quoted) {
      if (ch === '"') {
        if (src[index + 1] === '"') {
          cell += '"';
          index += 1;
        } else quoted = false;
      } else cell += ch;
      continue;
    }
    if (ch === '"') {
      quoted = true;
      continue;
    }
    if (ch === ",") {
      row.push(cell);
      cell = "";
      continue;
    }
    if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && src[index + 1] === "\n") index += 1;
      row.push(cell);
      cell = "";
      if (row.some((item) => item.trim())) rows.push(row);
      row = [];
      continue;
    }
    cell += ch;
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    if (row.some((item) => item.trim())) rows.push(row);
  }
  const headers = (rows[0] ?? []).map((header) => header.trim().toLowerCase());
  return rows.slice(1).map((values) => {
    const record: Record<string, string> = {};
    headers.forEach((header, index) => {
      if (header) record[header] = (values[index] ?? "").trim();
    });
    return record;
  });
}

export function csvPick(row: Record<string, string>, names: string[]): string {
  for (const name of names) {
    if (row[name]) return row[name] ?? "";
  }
  const found = Object.keys(row).find((key) => names.some((name) => key.includes(name)));
  return found ? row[found] ?? "" : "";
}

export function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

export function asArray(value: unknown): unknown[] {
  if (Array.isArray(value)) return value;
  const row = asRecord(value);
  if (row && Array.isArray(row.nodes)) return row.nodes;
  return [];
}

export function textOf(value: unknown): string {
  if (typeof value === "string") return value.trim();
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return "";
}

export function personOf(value: unknown): { email: string; name: string } {
  const row = asRecord(value);
  if (!row) return { email: "", name: "" };
  const email = textOf(row.email ?? row.emailAddress ?? row.email_address).toLowerCase();
  const name = textOf(row.name ?? row.displayName ?? row.display_name);
  return { email, name };
}

export function numberOf(value: unknown): number | null {
  const row = asRecord(value);
  if (row && "value" in row) return numberOf(row.value);
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() && Number.isFinite(Number(value))) return Number(value);
  return null;
}

export function rememberUser(doc: NormalizedImport, email: string, name: string) {
  const key = email.toLowerCase();
  if (!key && !name) return;
  if (key && doc.users.some((user) => user.email === key)) return;
  if (!key && doc.users.some((user) => !user.email && user.name === name)) return;
  doc.users.push({ email: key, name });
}

export function sourceLabel(source: ImportSource): "Jira" | "Linear" {
  return source === "jira" ? "Jira" : "Linear";
}

export function safeImportError(error: unknown): string {
  const message = error instanceof Error ? error.message : "Import failed";
  return message.replace(/(token|secret|password|api[_ -]?key)\s*[:=]\s*\S+/gi, "$1=[redacted]").slice(0, 500);
}
