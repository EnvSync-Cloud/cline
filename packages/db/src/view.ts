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
  assigneeEmail: string | null;
  priority: string;
  description: string;
  descriptionDocId: string | null;
  boardId: string | null;
  teamId: string | null;
  teamKey: string | null;
  teamName: string | null;
  projectId: string | null;
  projectName: string | null;
  teamNumber: number | null;
  estimate: number | null;
  dueDate: string | null;
  parentId: string | null;
  completedAt: string | null;
  canceledAt: string | null;
  trashedAt: string | null;
  labels: BoardLabel[];
  createdAt: string;
  updatedAt: string;
};

export type IssueCommentRecord = {
  id: string;
  issueId: string;
  authorId: string | null;
  authorName: string | null;
  authorEmail: string | null;
  body: string;
  createdAt: string;
  updatedAt: string;
};

export type TeamItem = {
  id: string;
  name: string;
  key: string;
  color: string;
};

export type BoardItem = {
  id: string;
  teamId: string | null;
  name: string;
  rank: string;
};

export type ProjectItem = {
  id: string;
  teamId: string | null;
  teamName: string | null;
  name: string;
  summary: string;
  status: string;
  health: string;
  priority: string;
  leadId: string | null;
  leadName: string | null;
  targetDate: string | null;
  issueCount: number;
  doneCount: number;
};

export type ViewItem = {
  id: string;
  name: string;
  boardId: string | null;
  teamId: string | null;
  projectId: string | null;
  assigneeId: string | null;
  state: WorkflowState | null;
};

export type BoardFocus = {
  boardId: string | null;
  teamId: string | null;
  projectId: string | null;
  assigneeId: string | null;
  viewId: string | null;
  scope: string | null;
  title: string;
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
  teams: TeamItem[];
  boards: BoardItem[];
  projects: ProjectItem[];
  views: ViewItem[];
  focus: BoardFocus;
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
  icon: string | null;
  teamId: string | null;
  projectId: string | null;
  ownerId: string | null;
};

export type FolderRecord = {
  id: string;
  parentId: string | null;
  name: string;
  icon: string | null;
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
  authorEmail: string | null;
  excerpt: string;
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
