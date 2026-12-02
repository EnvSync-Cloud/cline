import { setIssueLabelsAction, transitionIssueAction, updateIssueAction } from "@/lib/actions";
import { statusKind } from "@/components/issues/status-icon";
import type { IssueRow, MyIssuesData } from "./types";

export type BulkOp =
  | { type: "assignee"; userId: string | null }
  | { type: "unassign-me" }
  | { type: "status"; stateId: string; name: string }
  | { type: "priority"; priority: string }
  | { type: "project"; projectId: string | null }
  | { type: "label"; labelId: string; add: boolean }
  | { type: "estimate"; value: number | null }
  | { type: "team"; teamId: string }
  | { type: "due"; date: string | null };

type Board = MyIssuesData["board"];

/** Local optimistic patch so the list responds before the server round-trip finishes. */
export function patchRow(row: IssueRow, op: BulkOp, board: Board, me: string): IssueRow {
  switch (op.type) {
    case "assignee": {
      const member = board.members.find((item) => item.id === op.userId);
      return { ...row, assignee: member ? { id: member.id, name: member.name || member.email } : null };
    }
    case "unassign-me":
      return row.assignee?.id === me ? { ...row, assignee: null } : row;
    case "status":
      return { ...row, workflowStateId: op.stateId, statusName: op.name, statusKind: statusKind(op.name) };
    case "priority":
      return { ...row, priority: op.priority };
    case "project": {
      const project = board.projects.find((item) => item.id === op.projectId);
      return { ...row, project: project ? { id: project.id, name: project.name, icon: project.icon, color: project.color } : null };
    }
    case "label": {
      const label = board.labels.find((item) => item.id === op.labelId);
      if (!label) return row;
      const without = row.labels.filter((item) => item.id !== op.labelId);
      return { ...row, labels: op.add ? [...without, label] : without };
    }
    case "estimate":
      return { ...row, estimate: op.value };
    case "team":
      return { ...row, teamId: op.teamId };
    case "due":
      return { ...row, dueDate: op.date };
  }
}

async function runOne(row: IssueRow, op: BulkOp, me: string) {
  switch (op.type) {
    case "assignee":
      return updateIssueAction({ id: row.id, assigneeId: op.userId });
    case "unassign-me":
      if (row.assignee?.id !== me) return;
      return updateIssueAction({ id: row.id, assigneeId: null });
    case "status":
      return transitionIssueAction({ id: row.id, toStateId: op.stateId });
    case "priority":
      return updateIssueAction({ id: row.id, priority: op.priority });
    case "project":
      return updateIssueAction({ id: row.id, projectId: op.projectId });
    case "label": {
      const ids = row.labels.map((item) => item.id).filter((id) => id !== op.labelId);
      return setIssueLabelsAction(row.id, op.add ? [...ids, op.labelId] : ids);
    }
    case "estimate":
      return updateIssueAction({ id: row.id, estimate: op.value });
    case "team":
      return updateIssueAction({ id: row.id, teamId: op.teamId });
    case "due":
      return updateIssueAction({ id: row.id, dueDate: op.date });
  }
}

export async function runBulk(rows: IssueRow[], op: BulkOp, me: string): Promise<{ ok: number; failed: number; message: string | null }> {
  const results = await Promise.allSettled(rows.map((row) => runOne(row, op, me)));
  const failures = results.filter((result): result is PromiseRejectedResult => result.status === "rejected");
  const first = failures[0]?.reason;
  return { ok: results.length - failures.length, failed: failures.length, message: first instanceof Error ? first.message : null };
}
