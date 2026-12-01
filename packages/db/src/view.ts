import type { MemberRole, RbacRole, VisibilityFlag, WorkflowState } from "@cline/config";

export type BoardLabel = {
  id: string;
  name: string;
  color: string;
};

export type BoardIssue = {
  id: string;
  number: number;
  title: string;
  state: WorkflowState;
  rank: string;
  cycleId: string | null;
  cycleName: string | null;
  points: number | null;
  assigneeId: string | null;
  assigneeName: string | null;
  descriptionDocId: string | null;
  labels: BoardLabel[];
  createdAt: string;
  updatedAt: string;
};

export type CycleItem = {
  id: string;
  name: string;
  startsAt: string | null;
  endsAt: string | null;
};

export type MemberItem = {
  id: string;
  name: string | null;
  email: string;
  role: MemberRole;
};

export type BoardData = {
  issues: BoardIssue[];
  cycles: CycleItem[];
  labels: BoardLabel[];
  members: MemberItem[];
};

export type DocListItem = {
  id: string;
  title: string;
  updatedAt: string;
  visibility: VisibilityFlag;
};

export type DocRecord = DocListItem & {
  kind: "page" | "issue_description";
  folderId: string | null;
  parentId: string | null;
  rank: string;
  restricted: boolean;
  plainText: string;
};

export type FolderRecord = {
  id: string;
  parentId: string | null;
  name: string;
  rank: string;
  visibility: VisibilityFlag;
  restricted: boolean;
};

export type DocCommentRecord = {
  id: string;
  docId: string;
  blockId: string;
  authorId: string | null;
  authorName: string | null;
  body: string;
  resolvedAt: string | null;
  createdAt: string;
};

export type PermissionRecord = {
  id: string;
  folderId: string | null;
  docId: string | null;
  userId: string;
  role: RbacRole;
};

export type PublicSnapshotRecord = {
  slug: string;
  title: string;
  html: string;
  mdx: string;
  targetType: "doc" | "board";
};
