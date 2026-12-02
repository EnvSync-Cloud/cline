import type { EstimateScale } from "@cline/config/constants";
import type { BoardData, BoardLabel } from "@cline/db";

export type MyIssuesTab = "assigned" | "created" | "subscribed" | "activity";

export const MY_ISSUES_TABS: { id: MyIssuesTab; label: string }[] = [
  { id: "assigned", label: "Assigned" },
  { id: "created", label: "Created" },
  { id: "subscribed", label: "Subscribed" },
  { id: "activity", label: "Activity" },
];

export type StatusGroup = "backlog" | "todo" | "progress" | "done" | "canceled";

export type IssueRow = {
  id: string;
  key: string;
  title: string;
  priority: string;
  statusName: string;
  statusKind: StatusGroup;
  workflowStateId: string | null;
  parentId: string | null;
  labels: { id: string; name: string; color: string }[];
  project: { id: string; name: string; icon: string | null; color: string | null } | null;
  teamId: string | null;
  dueDate: string | null;
  estimate: number | null;
  assignee: { id: string; name: string } | null;
  createdAt: string;
  updatedAt: string;
  childDone: number;
  childTotal: number;
  pr: string | null;
  /** Direct children, for the sub-issue "Navigation" popover. */
  subIssues?: SubIssue[];
  /** Shown only as muted tree context for a child row, not part of this tab's result. */
  context?: boolean;
};

export type SubIssue = {
  id: string;
  key: string;
  title: string;
  statusName: string;
  priority: string;
  assignee: string | null;
  project: { name: string; icon: string | null; color: string | null } | null;
};

export type BoardLabelWithTeam = BoardLabel & { teamId: string | null };

export type MyIssuesData = {
  tab: MyIssuesTab;
  userId: string;
  userName: string;
  rows: IssueRow[];
  /** Parents of rows that are not themselves part of the result, used as muted context. */
  contextRows: IssueRow[];
  board: Pick<BoardData, "members" | "teams" | "projects" | "workflow"> & { labels: BoardLabelWithTeam[] };
  /** Estimate scale per team id (defaults to points). */
  teamScales: Record<string, EstimateScale>;
};
