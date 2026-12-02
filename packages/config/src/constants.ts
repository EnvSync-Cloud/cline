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

export const MEDIA_OWNER_TYPES = ["doc", "issue", "workspace"] as const;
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

export const SESSION_COOKIE = "cline_session";
export const INVITE_COOKIE = "cline_invite";
export const OIDC_STATE_COOKIE = "cline_oidc_state";
export const OIDC_VERIFIER_COOKIE = "cline_oidc_verifier";

export const SESSION_TTL_SECONDS = 60 * 60 * 24 * 30;
export const WS_TOKEN_TTL_SECONDS = 60 * 5;
export const INVITE_TTL_SECONDS = 60 * 60 * 24 * 7;

export const RBAC_RANK: Record<RbacRole, number> = {
  viewer: 1,
  commenter: 2,
  editor: 3,
  owner: 4,
};

export function issueKey(number: number): string {
  return `${ISSUE_KEY_PREFIX}-${number}`;
}

export function parseIssueKey(value: string): number | null {
  const match = value.trim().match(/^(?:CLN-)?(\d+)$/i);
  if (!match?.[1]) return null;
  const number = Number(match[1]);
  return Number.isInteger(number) && number > 0 ? number : null;
}
