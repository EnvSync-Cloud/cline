// TODO: canonical constants for the rest of the monorepo. Keep these as the
// source of truth; do not fork a second copy in apps or services.
// - Fixed workflow states: Backlog, Todo, In Progress, Done (no custom states)
// - Visibility flags: internal | public (internal is the default)
// - RBAC role enums for per-folder/doc permission overrides
// Left for local Grok CLI TeachX. Values below are the specified set, not a complete RBAC matrix.

export const WORKFLOW_STATES = ["Backlog", "Todo", "In Progress", "Done"] as const;
export type WorkflowState = (typeof WORKFLOW_STATES)[number];

export const VISIBILITY_FLAGS = ["internal", "public"] as const;
export type VisibilityFlag = (typeof VISIBILITY_FLAGS)[number];

export const RBAC_ROLES = ["owner", "editor", "commenter", "viewer"] as const;
export type RbacRole = (typeof RBAC_ROLES)[number];
