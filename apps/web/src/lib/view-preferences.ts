/** Per-user, per-context view picker persistence (PLAN.md §B.12B, Item 68). Shared by client + server. */
export type IssueViewMode = "list" | "board" | "gantt";
export type IssueStatusMode = "unified" | "native";

export type ViewPreference = {
  viewMode?: IssueViewMode;
  statusMode?: IssueStatusMode;
  groupBy?: string | null;
  updatedAt: number;
};

/** Stored inside `user_preferences.ui_state.viewPrefs` keyed by context. */
export const VIEW_PREFS_KEY = "viewPrefs";
export const VIEW_PREFS_LIMIT = 120;
export const VIEW_PREFS_STORAGE = "cline:view-prefs:v1";

/** `board:<id>` | `team:<id>` | `project:<id>` | `my-issues` | `view:<id>` | `home` */
export function viewContextKey(focus: { boardId?: string | null; teamId?: string | null; projectId?: string | null; viewId?: string | null; scope?: string | null; assigneeId?: string | null }): string {
  if (focus.viewId) return `view:${focus.viewId}`;
  if (focus.boardId) return `board:${focus.boardId}`;
  if (focus.projectId) return `project:${focus.projectId}`;
  if (focus.teamId) return `team:${focus.teamId}`;
  if (focus.scope) return `scope:${focus.scope}`;
  if (focus.assigneeId) return `assignee:${focus.assigneeId}`;
  return "home";
}

const VIEW_MODES: IssueViewMode[] = ["list", "board", "gantt"];
const STATUS_MODES: IssueStatusMode[] = ["unified", "native"];

export function isContextKey(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= 80 && /^[a-z-]+(:[A-Za-z0-9_-]+)?$/.test(value);
}

export function sanitizePreference(value: unknown): ViewPreference | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const raw = value as Record<string, unknown>;
  const out: ViewPreference = { updatedAt: typeof raw.updatedAt === "number" && Number.isFinite(raw.updatedAt) ? raw.updatedAt : 0 };
  if (VIEW_MODES.includes(raw.viewMode as IssueViewMode)) out.viewMode = raw.viewMode as IssueViewMode;
  if (STATUS_MODES.includes(raw.statusMode as IssueStatusMode)) out.statusMode = raw.statusMode as IssueStatusMode;
  if (typeof raw.groupBy === "string" && raw.groupBy.length <= 24) out.groupBy = raw.groupBy;
  else if (raw.groupBy === null) out.groupBy = null;
  return out;
}

export function readViewPrefs(uiState: Record<string, unknown> | null | undefined): Record<string, ViewPreference> {
  const raw = uiState?.[VIEW_PREFS_KEY];
  const out: Record<string, ViewPreference> = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!isContextKey(key)) continue;
    const pref = sanitizePreference(value);
    if (pref) out[key] = pref;
  }
  return out;
}

/** Keeps the newest N contexts so ui_state never grows unbounded. */
export function prunePrefs(prefs: Record<string, ViewPreference>): Record<string, ViewPreference> {
  const entries = Object.entries(prefs).sort((a, b) => b[1].updatedAt - a[1].updatedAt).slice(0, VIEW_PREFS_LIMIT);
  return Object.fromEntries(entries);
}
