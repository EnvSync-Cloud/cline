export type IssueTemplateDefaults = {
  state?: string | null;
  priority?: string | null;
  estimate?: number | null;
  assigneeId?: string | null;
  projectId?: string | null;
  dueOffsetDays?: number | null;
};

function isoDate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function fill(value: string, tokens: { date: string; user: string }): string {
  return value.replaceAll("{{date}}", tokens.date).replaceAll("{{user}}", tokens.user);
}

export function applyIssueTemplate(
  template: { titleTemplate: string; bodyMd: string; defaults?: IssueTemplateDefaults | null },
  ctx: { userName: string; date?: Date },
): { title: string; description: string; defaults: IssueTemplateDefaults; dueDate: string | null } {
  const date = ctx.date ?? new Date();
  const tokens = { date: isoDate(date), user: ctx.userName || "Someone" };
  const defaults = template.defaults ?? {};
  let dueDate: string | null = null;
  if (defaults.dueOffsetDays != null && Number.isFinite(defaults.dueOffsetDays)) {
    const due = new Date(date);
    due.setDate(due.getDate() + defaults.dueOffsetDays);
    dueDate = isoDate(due);
  }
  const title = fill(template.titleTemplate || "", tokens).trim() || "Untitled";
  return { title, description: fill(template.bodyMd || "", tokens), defaults, dueDate };
}
