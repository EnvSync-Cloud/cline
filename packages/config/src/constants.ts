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

export const MEDIA_OWNER_TYPES = ["doc", "issue"] as const;
export type MediaOwnerType = (typeof MEDIA_OWNER_TYPES)[number];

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
