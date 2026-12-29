// Canonical constants for the monorepo. Do not fork a second copy in apps or services.

export const WORKFLOW_STATES = ["Backlog", "Todo", "In Progress", "Done"] as const;
export type WorkflowState = (typeof WORKFLOW_STATES)[number];

export const VISIBILITY_FLAGS = ["internal", "public"] as const;
export type VisibilityFlag = (typeof VISIBILITY_FLAGS)[number];

export const RBAC_ROLES = ["owner", "editor", "commenter", "viewer"] as const;
export type RbacRole = (typeof RBAC_ROLES)[number];

export const MEMBER_ROLES = ["admin", "member"] as const;
export type MemberRole = (typeof MEMBER_ROLES)[number];

export const DOC_KINDS = ["page", "issue_description"] as const;
export type DocKind = (typeof DOC_KINDS)[number];

export const MEDIA_OWNER_TYPES = ["doc", "issue", "workspace", "project", "comment", "template", "emoji"] as const;
export type MediaOwnerType = (typeof MEDIA_OWNER_TYPES)[number];

export const TEAM_VISIBILITY = ["public", "restricted", "private"] as const;
export type TeamVisibility = (typeof TEAM_VISIBILITY)[number];

export const USER_STATUS = ["active", "suspended", "removed"] as const;
export type UserStatus = (typeof USER_STATUS)[number];

export const MAX_TEAM_DEPTH = 5;

export const DOMAIN_POLICIES = ["restrict_invites", "off"] as const;
export type DomainPolicy = (typeof DOMAIN_POLICIES)[number];

/** Event types permitted to fan out to external channels. Empty workspace list keeps current behaviour. */
export const APPROVED_EVENT_TYPES = [
  "issue.created",
  "issue.state_changed",
  "project.status_changed",
  "project.update_created",
  "member.invited",
  "member.suspended",
  "webhook.github",
  "webhook.betterstack",
] as const;
export type ApprovedEventType = (typeof APPROVED_EVENT_TYPES)[number];

/** Uppercase letter, then 1–5 letters or digits. `teams.key` is this shortcode. */
export const TEAM_KEY_REGEX = /^[A-Z][A-Z0-9]{1,5}$/;

export const INVITE_LINK_COOKIE = "cline_invite_link";

export const TEAM_MEMBER_ROLES = ["lead", "member"] as const;
export type TeamMemberRole = (typeof TEAM_MEMBER_ROLES)[number];

export const WORKSPACE_MEDIA_OWNER_ID = "00000000-0000-4000-8000-000000000001";

export const DISPLAY_NAME_MODES = ["full", "first"] as const;
export type DisplayNameMode = (typeof DISPLAY_NAME_MODES)[number];

/** 0 Sunday, 1 Monday, 6 Saturday. */
export const FIRST_DAYS_OF_WEEK = [0, 1, 6] as const;
export type FirstDayOfWeek = (typeof FIRST_DAYS_OF_WEEK)[number];

export const HOME_VIEWS = ["my_issues", "inbox", "active_team", "projects", "docs", "pulse"] as const;
export type HomeView = (typeof HOME_VIEWS)[number];

export const COMMENT_SEND_KEYS = ["enter", "shift_enter", "cmd_enter"] as const;
export type CommentSendKey = (typeof COMMENT_SEND_KEYS)[number];

export const FONT_SIZES = ["small", "default", "large"] as const;
export type FontSize = (typeof FONT_SIZES)[number];

export const DIAGRAM_STYLES = ["mermaid", "uml"] as const;
export type DiagramStyle = (typeof DIAGRAM_STYLES)[number];

/** Dark only. A future multi-theme release loosens the database check. */
export const THEMES = ["dark"] as const;
export type ThemeName = (typeof THEMES)[number];

export const NOTIFICATION_EVENTS = [
  "mention",
  "assignment",
  "status_change",
  "comment",
  "project_update",
  "announcement",
  "due_date",
  "pr_review",
  "team_update",
] as const;
export type NotificationEvent = (typeof NOTIFICATION_EVENTS)[number];

export const DIGEST_FREQUENCIES = ["off", "daily", "weekly"] as const;
export type DigestFrequency = (typeof DIGEST_FREQUENCIES)[number];

/** Inbox rows. Preference toggles stay on NOTIFICATION_EVENTS; branch/PR/webhook map onto those. */
export const INBOX_NOTIFICATION_TYPES = [
  "mention",
  "assignment",
  "status_change",
  "comment",
  "project_update",
  "announcement",
  "due_date",
  "pr_review",
  "branch_linked",
  "pr_linked",
  "team_update",
  "webhook_event",
  "release_ready",
  "agent_approval",
] as const;
export type InboxNotificationType = (typeof INBOX_NOTIFICATION_TYPES)[number];

export const NOTIFICATION_CHANNELS = ["in_app", "email", "slack"] as const;
export type NotificationChannel = (typeof NOTIFICATION_CHANNELS)[number];

export const DELIVERY_STATUSES = ["pending", "sent", "failed", "skipped", "deferred", "digest"] as const;
export type DeliveryStatus = (typeof DELIVERY_STATUSES)[number];

export const INBOX_SOURCES = [
  "github",
  "betterstack",
  "system",
  "gitlab",
  "sentry",
  "dash0",
  "datadog",
  "incident_io",
  "sumo_logic",
  "jam",
  "zendesk",
  "triggerdev",
  "vanta",
  "drata",
  "figma",
  "notion",
  "airtable",
] as const;
export type InboxSource = (typeof INBOX_SOURCES)[number];

export const ANNOUNCEMENT_SCOPES = ["workspace", "team", "project"] as const;
export type AnnouncementScope = (typeof ANNOUNCEMENT_SCOPES)[number];

export const INTEGRATION_PROVIDERS = [
  "github",
  "slack",
  "discord",
  "google_calendar",
  "notion",
  "figma",
  "gitlab",
  "google_sheets",
  "sentry",
  "dash0",
  "warp",
  "cursor_mcp",
  "datadog",
  "incident_io",
  "sumo_logic",
  "betterstack",
  "posthog",
  "jam",
  "loom",
  "zendesk",
  "triggerdev",
  "airtable",
  "vanta",
  "drata",
  "coderabbit",
] as const;
export type IntegrationProvider = (typeof INTEGRATION_PROVIDERS)[number];

export const INTEGRATION_SCOPES = ["workspace", "user"] as const;
export type IntegrationScope = (typeof INTEGRATION_SCOPES)[number];

export const SYNC_DIRECTIONS = ["inbound", "bidirectional"] as const;
export type SyncDirection = (typeof SYNC_DIRECTIONS)[number];

export const EXTERNAL_LINK_KINDS = ["branch", "pr", "issue", "incident", "alert", "ticket", "error"] as const;
export type ExternalLinkKind = (typeof EXTERNAL_LINK_KINDS)[number];

export const EXTERNAL_LINK_STATES = ["open", "merged", "closed", "draft"] as const;
export type ExternalLinkState = (typeof EXTERNAL_LINK_STATES)[number];

export const PROJECT_WEBHOOK_EVENTS = ["project.status_changed", "project.update_created"] as const;
export type ProjectWebhookEvent = (typeof PROJECT_WEBHOOK_EVENTS)[number];

export const CLINE_LINK_MARKER_PREFIX = "<!-- cline-link:";

export function clineLinkMarker(issueKey: string): string {
  return `${CLINE_LINK_MARKER_PREFIX}${issueKey} -->`;
}

/** Hidden on GitHub. A comment that contains it is the app's own reply and is not a new command. */
export const GITHUB_COMMAND_MARKER = "<!-- cline-command -->";

export const CUSTOM_EMOJI_SHORTCODE = /^[a-z0-9_]+$/;
export const MAX_CUSTOM_EMOJI_BYTES = 128 * 1024;

/** jdecked Twemoji SVG assets. Configured as a base so the repo does not vendor every glyph. */
export const TWEMOJI_ASSET_BASE = "https://cdn.jsdelivr.net/gh/jdecked/twemoji@15.1.0/assets/";

export type TeamInherit = {
  workflow: boolean;
  labels: boolean;
  cycles: boolean;
  estimates: boolean;
};

export const DEFAULT_TEAM_INHERIT: TeamInherit = {
  workflow: false,
  labels: false,
  cycles: false,
  estimates: false,
};

export const PUBLISH_TARGETS = ["doc", "board"] as const;
export type PublishTarget = (typeof PUBLISH_TARGETS)[number];

export const ISSUE_KEY_PREFIX = "CLN";

export const RELATION_TYPES = ["related", "blocks", "duplicate"] as const;
export type RelationType = (typeof RELATION_TYPES)[number];

export const RELATION_VIEWS = ["related", "blocks", "blocked_by", "duplicate", "duplicated_by"] as const;
export type RelationView = (typeof RELATION_VIEWS)[number];

export const ESTIMATE_SCALES = ["none", "points", "fibonacci", "tshirt", "linear"] as const;
export type EstimateScale = (typeof ESTIMATE_SCALES)[number];

export const ESTIMATE_CHOICES: Record<EstimateScale, { value: number; label: string }[]> = {
  none: [],
  points: [1, 2, 3, 5, 8, 13].map((value) => ({ value, label: String(value) })),
  fibonacci: [1, 2, 3, 5, 8, 13, 21].map((value) => ({ value, label: String(value) })),
  tshirt: [
    { value: 1, label: "XS" },
    { value: 2, label: "S" },
    { value: 3, label: "M" },
    { value: 5, label: "L" },
    { value: 8, label: "XL" },
    { value: 13, label: "XXL" },
  ],
  linear: [1, 2, 3, 4, 5].map((value) => ({ value, label: String(value) })),
};

export const ACTIVITY_TYPES = [
  "created",
  "title",
  "description",
  "state",
  "priority",
  "assignee",
  "estimate",
  "due_date",
  "label_added",
  "label_removed",
  "project_added",
  "project_removed",
  "relation_added",
  "relation_removed",
  "parent",
  "cycle",
  "team",
  "release",
  "comment",
  "link_added",
  "branch_linked",
  "pr_linked",
  "delegate",
] as const;
export type ActivityType = (typeof ACTIVITY_TYPES)[number];

export const LABEL_SCOPES = ["issue", "project"] as const;
export type LabelScope = (typeof LABEL_SCOPES)[number];

export const PROJECT_STATUS_CATEGORIES = ["backlog", "planned", "started", "completed", "canceled"] as const;
export type ProjectStatusCategory = (typeof PROJECT_STATUS_CATEGORIES)[number];

export const HEALTH_VALUES = ["on_track", "at_risk", "off_track", "none"] as const;
export type HealthValue = (typeof HEALTH_VALUES)[number];

export const PROJECT_PRIORITIES = ["none", "urgent", "high", "medium", "low"] as const;
export type ProjectPriority = (typeof PROJECT_PRIORITIES)[number];

export const INITIATIVE_STATUSES = ["proposed", "planned", "active", "completed", "canceled"] as const;
export type InitiativeStatus = (typeof INITIATIVE_STATUSES)[number];

export const WORKFLOW_CATEGORIES = ["backlog", "unstarted", "started", "completed", "canceled"] as const;
export type WorkflowCategory = (typeof WORKFLOW_CATEGORIES)[number];

export const CATEGORY_TO_LEGACY_STATE: Record<WorkflowCategory, WorkflowState> = {
  backlog: "Backlog",
  unstarted: "Todo",
  started: "In Progress",
  completed: "Done",
  canceled: "Done",
};

export const LEGACY_STATE_TO_CATEGORY: Record<WorkflowState, WorkflowCategory> = {
  Backlog: "backlog",
  Todo: "unstarted",
  "In Progress": "started",
  Done: "completed",
};

export const MAX_INITIATIVE_DEPTH = 5;
export const CYCLE_MAX_WEEKS = 8;

export const VIEW_SCOPES = ["personal", "team", "workspace"] as const;
export type ViewScope = (typeof VIEW_SCOPES)[number];

export const VIEW_LAYOUTS = ["board", "list"] as const;
export type ViewLayout = (typeof VIEW_LAYOUTS)[number];

export const WORKFLOW_SCOPES = ["workspace", "team", "project", "board"] as const;
export type WorkflowScope = (typeof WORKFLOW_SCOPES)[number];

export const RELEASE_STATUSES = ["unreleased", "released", "archived"] as const;
export type ReleaseStatus = (typeof RELEASE_STATUSES)[number];

export const CYCLE_STATUSES = ["upcoming", "active", "completed"] as const;
export type CycleStatus = (typeof CYCLE_STATUSES)[number];

export const DEPLOY_LANGUAGES = ["javascript", "shell"] as const;
export type DeployLanguage = (typeof DEPLOY_LANGUAGES)[number];

export const DEPLOY_TRIGGERS = ["workflow_stage"] as const;
export type DeployTrigger = (typeof DEPLOY_TRIGGERS)[number];

/** Legacy `projects.status` text mirrored from the status category. */
export const PROJECT_CATEGORY_TO_STATUS: Record<ProjectStatusCategory, string> = {
  backlog: "backlog",
  planned: "planned",
  started: "started",
  completed: "completed",
  canceled: "canceled",
};

export type ProjectTemplateDefaults = {
  statusId?: string | null;
  priority?: string | null;
  teamIds?: string[];
  milestones?: { name: string; description?: string; targetDate?: string | null }[];
  labelIds?: string[];
  leadId?: string | null;
  health?: string | null;
};

export function categoryToLegacyState(category: string): WorkflowState {
  if (category in CATEGORY_TO_LEGACY_STATE) return CATEGORY_TO_LEGACY_STATE[category as WorkflowCategory];
  return "Backlog";
}

export const RESOURCE_KINDS = ["link", "attachment", "pr", "branch"] as const;
export type ResourceKind = (typeof RESOURCE_KINDS)[number];

export function estimateLabel(scale: EstimateScale, value: number | null | undefined): string {
  if (value == null || Number.isNaN(value)) return "No estimate";
  const match = ESTIMATE_CHOICES[scale].find((choice) => choice.value === value);
  return match?.label ?? String(value);
}

export function estimateAllowed(scale: EstimateScale, value: number | null): boolean {
  if (value == null) return true;
  if (!Number.isFinite(value) || value < 0) return false;
  if (scale === "none") return false;
  if (scale === "points") return true;
  return ESTIMATE_CHOICES[scale].some((choice) => choice.value === value);
}

export const SESSION_COOKIE = "cline_session";
export const INVITE_COOKIE = "cline_invite";
export const OIDC_STATE_COOKIE = "cline_oidc_state";
export const OIDC_VERIFIER_COOKIE = "cline_oidc_verifier";

export const SESSION_TTL_SECONDS = 60 * 60 * 24 * 30;

export const API_KEY_SCOPES = ["read", "write", "admin", "connectors", "media"] as const;
export type ApiKeyScope = (typeof API_KEY_SCOPES)[number];

/** OAuth app registration scopes. `app:*` are app capabilities, not access-token grants. */
export const OAUTH_SCOPES = ["read", "write", "issues:create", "comments:create", "admin", "app:assignable", "app:mentionable", "app:m2m", "app:dcr"] as const;
export type OAuthScope = (typeof OAUTH_SCOPES)[number];

export const OAUTH_TOKEN_SCOPES = ["read", "write", "issues:create", "comments:create", "admin"] as const;
export type OAuthTokenScope = (typeof OAUTH_TOKEN_SCOPES)[number];

export const OAUTH_APP_CAPABILITIES = ["app:assignable", "app:mentionable", "app:m2m", "app:dcr"] as const;

/** `client_credentials` grant: the app's client ID + secret mint short-lived machine tokens. */
export const OAUTH_M2M_SCOPE = "app:m2m";
/** MCP clients may self-register (RFC 7591) under this app when the DCR registration flag is on. */
export const OAUTH_DCR_SCOPE = "app:dcr";

export const OAUTH_APP_CAPABILITY_LABELS: Record<(typeof OAUTH_APP_CAPABILITIES)[number], { label: string; hint: string }> = {
  "app:assignable": { label: "Assignable", hint: "Agent apps can be delegated issues." },
  "app:mentionable": { label: "Mentionable", hint: "Members can @mention the app in comments." },
  "app:m2m": { label: "Use as M2M", hint: "Client ID + secret mint short-lived tokens via client_credentials." },
  "app:dcr": { label: "Use for DCR clients", hint: "MCP clients can self-register under this app's client ID." },
};

export const FEATURE_FLAGS = {
  dcrRegistration: {
    env: "FEATURE_DCR_REGISTRATION",
    label: "DCR registration",
    description: "Dynamic client registration (RFC 7591) for MCP clients at /api/oauth/register.",
    default: false,
  },
  cimd: {
    env: "FEATURE_CIMD",
    label: "CIMD",
    description: "OAuth Client ID Metadata Documents. A client_id may be an HTTPS URL of a public client's metadata.",
    default: false,
  },
} as const;

/** Ceiling for tokens issued to an `is_agent` app. `write` means non-terminal state changes only. */
export const AGENT_TOKEN_SCOPES = ["read", "comments:create", "write"] as const;

export const AGENT_COMMENT_KINDS = ["comment", "thought", "question", "response"] as const;
export type AgentCommentKind = (typeof AGENT_COMMENT_KINDS)[number];

export const API_VERSION = "v1";
export const API_RATE_LIMIT = 120;
export const API_RATE_WINDOW_SECONDS = 60;
export const OAUTH_CODE_TTL_SECONDS = 60;
/**
 * MCP and other OAuth access tokens.
 * Was 1 hour. Default is 30 days so MCP clients are not forced through a refresh every hour.
 * Override with `OAUTH_ACCESS_TTL_SECONDS` (integer seconds, 60 through 400 days).
 */
export const DEFAULT_OAUTH_ACCESS_TTL_SECONDS = 60 * 60 * 24 * 30;
/**
 * OAuth refresh tokens. Was 30 days. Default is 90 days and is renewed on refresh.
 * Override with `OAUTH_REFRESH_TTL_SECONDS`.
 */
export const DEFAULT_OAUTH_REFRESH_TTL_SECONDS = 60 * 60 * 24 * 90;
/**
 * Machine-to-machine (`client_credentials`) access tokens. No refresh token is issued.
 * Was 15 minutes. Default is 30 days because MCP clients that use this grant cannot refresh.
 * Override with `OAUTH_M2M_TTL_SECONDS`.
 */
export const DEFAULT_OAUTH_M2M_TTL_SECONDS = 60 * 60 * 24 * 30;
const OAUTH_TTL_MIN_SECONDS = 60;
const OAUTH_TTL_MAX_SECONDS = 60 * 60 * 24 * 400;

/** @deprecated Use {@link oauthAccessTtlSeconds}. Kept as the generous default for older imports. */
export const OAUTH_ACCESS_TTL_SECONDS = DEFAULT_OAUTH_ACCESS_TTL_SECONDS;
/** @deprecated Use {@link oauthRefreshTtlSeconds}. */
export const OAUTH_REFRESH_TTL_SECONDS = DEFAULT_OAUTH_REFRESH_TTL_SECONDS;
/** @deprecated Use {@link oauthM2mTtlSeconds}. */
export const OAUTH_M2M_TTL_SECONDS = DEFAULT_OAUTH_M2M_TTL_SECONDS;

export function readTtlSeconds(raw: string | undefined, fallback: number): number {
  if (raw == null || raw.trim() === "") return fallback;
  const value = Number(raw);
  if (!Number.isFinite(value) || !Number.isInteger(value) || value < OAUTH_TTL_MIN_SECONDS || value > OAUTH_TTL_MAX_SECONDS) return fallback;
  return value;
}

export function oauthAccessTtlSeconds(env: NodeJS.ProcessEnv = process.env): number {
  return readTtlSeconds(env.OAUTH_ACCESS_TTL_SECONDS, DEFAULT_OAUTH_ACCESS_TTL_SECONDS);
}

export function oauthRefreshTtlSeconds(env: NodeJS.ProcessEnv = process.env): number {
  return readTtlSeconds(env.OAUTH_REFRESH_TTL_SECONDS, DEFAULT_OAUTH_REFRESH_TTL_SECONDS);
}

export function oauthM2mTtlSeconds(env: NodeJS.ProcessEnv = process.env): number {
  return readTtlSeconds(env.OAUTH_M2M_TTL_SECONDS, DEFAULT_OAUTH_M2M_TTL_SECONDS);
}
export const WEBHOOK_RETRY_LIMIT = 5;

export const USAGE_METRICS = [
  "storage_bytes",
  "media_files",
  "api_calls",
  "issues_created",
  "issues_updated",
  "comments_created",
  "documents_created",
  "doc_edits",
  "projects_created",
  "mcp_calls",
  "webhook_events",
  "logins",
] as const;
export type UsageMetric = (typeof USAGE_METRICS)[number];

export const USAGE_GAUGES = ["storage_bytes", "media_files"] as const;
export type UsageGauge = (typeof USAGE_GAUGES)[number];

export const IMPORT_SOURCES = ["jira", "linear"] as const;
export type ImportSource = (typeof IMPORT_SOURCES)[number];

export const IMPORT_MODES = ["dry_run", "import"] as const;
export type ImportMode = (typeof IMPORT_MODES)[number];

export const MCP_TRANSPORTS = ["streamable_http", "sse"] as const;
export type McpTransport = (typeof MCP_TRANSPORTS)[number];

export const MCP_AUTH_TYPES = ["none", "bearer", "header"] as const;
export type McpAuthType = (typeof MCP_AUTH_TYPES)[number];

export const CONNECTOR_SCOPES = ["workspace", "user"] as const;
export type ConnectorScope = (typeof CONNECTOR_SCOPES)[number];
export const WS_TOKEN_TTL_SECONDS = 60 * 5;
export const INVITE_TTL_SECONDS = 60 * 60 * 24 * 7;

export const RBAC_RANK: Record<RbacRole, number> = {
  viewer: 1,
  commenter: 2,
  editor: 3,
  owner: 4,
};

export function issueKey(number: number): string;
export function issueKey(teamKey: string, teamNumber: number): string;
export function issueKey(teamOrNumber: string | number, teamNumber?: number): string {
  if (typeof teamOrNumber === "number" || teamNumber === undefined) return `${ISSUE_KEY_PREFIX}-${teamOrNumber}`;
  return `${teamOrNumber.toUpperCase()}-${teamNumber}`;
}

export function displayIssueKey(issue: { number: number; teamKey?: string | null; teamNumber?: number | null }): string {
  if (issue.teamKey && issue.teamNumber) return issueKey(issue.teamKey, issue.teamNumber);
  return issueKey(issue.number);
}

export type ParsedIssueKey = {
  teamKey: string;
  number: number;
  /** Bare numbers and the `CLN-` prefix stay resolvable as the global issue number. */
  legacy: boolean;
};

export function parseIssueKey(value: string): ParsedIssueKey | null {
  const trimmed = value.trim();
  const bare = trimmed.match(/^(\d+)$/);
  if (bare?.[1]) {
    const number = Number(bare[1]);
    if (!Number.isInteger(number) || number <= 0) return null;
    return { teamKey: ISSUE_KEY_PREFIX, number, legacy: true };
  }
  const match = trimmed.match(/^([A-Za-z][A-Za-z0-9]{1,5})-(\d+)$/);
  if (!match?.[1] || !match[2]) return null;
  const teamKey = match[1].toUpperCase();
  const number = Number(match[2]);
  if (!TEAM_KEY_REGEX.test(teamKey) || !Number.isInteger(number) || number <= 0) return null;
  return { teamKey, number, legacy: teamKey === ISSUE_KEY_PREFIX };
}
