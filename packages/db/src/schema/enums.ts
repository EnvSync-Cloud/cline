import {
  DOC_KINDS,
  MEDIA_OWNER_TYPES,
  MEMBER_ROLES,
  PUBLISH_TARGETS,
  RBAC_ROLES,
  VISIBILITY_FLAGS,
  TEAM_VISIBILITY,
  WORKFLOW_STATES,
  type DocKind,
  type MediaOwnerType,
  type MemberRole,
  type PublishTarget,
  type RbacRole,
  type TeamVisibility,
  type VisibilityFlag,
  type WorkflowState,
} from "@cline/config";
import { pgEnum } from "drizzle-orm/pg-core";

export const workflowStateEnum = pgEnum("workflow_state", WORKFLOW_STATES);
export const visibilityEnum = pgEnum("visibility", VISIBILITY_FLAGS);
export const rbacRoleEnum = pgEnum("rbac_role", RBAC_ROLES);
export const memberRoleEnum = pgEnum("member_role", MEMBER_ROLES);
export const docKindEnum = pgEnum("doc_kind", DOC_KINDS);
export const mediaOwnerTypeEnum = pgEnum("media_owner_type", MEDIA_OWNER_TYPES);
export const publishTargetEnum = pgEnum("publish_target", PUBLISH_TARGETS);
export const teamVisibilityEnum = pgEnum("team_visibility", TEAM_VISIBILITY);

export type {
  DocKind,
  MediaOwnerType,
  MemberRole,
  PublishTarget,
  RbacRole,
  VisibilityFlag,
  TeamVisibility,
  WorkflowState,
};
