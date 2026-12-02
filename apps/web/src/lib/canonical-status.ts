/**
 * Canonical status mapping (PLAN.md §B.12B, Item 68).
 *
 * Boards/projects can run bespoke workflows with heterogeneous states. Cross-board
 * surfaces normalize every board-native state into one of five canonical buckets
 * (aligned with workflow categories) without ever mutating the stored issue state.
 */
import { WORKFLOW_CATEGORIES, categoryToLegacyState, type WorkflowCategory, type WorkflowState } from "@cline/config/constants";

export type CanonicalKey = WorkflowCategory;
export type StatusMode = "unified" | "native";

export const CANONICAL_ORDER: readonly CanonicalKey[] = WORKFLOW_CATEGORIES;

export const CANONICAL_LABEL: Record<CanonicalKey, string> = {
  backlog: "Backlog",
  unstarted: "Todo",
  started: "In Progress",
  completed: "Done",
  canceled: "Canceled",
};

/** Name used by StatusIcon so canonical groups render the familiar Linear glyphs. */
export const CANONICAL_ICON_NAME: Record<CanonicalKey, string> = {
  backlog: "Backlog",
  unstarted: "Todo",
  started: "In Progress",
  completed: "Done",
  canceled: "Canceled",
};

export type WorkflowStateLike = { id: string; name: string; category: string; position?: number; isInitial?: boolean };
export type WorkflowLike = { id: string; name: string; states: WorkflowStateLike[] };

/** Index of every known workflow state, so any native state id resolves to its workflow. */
export type WorkflowMap = {
  workflows: Map<string, WorkflowLike>;
  stateToWorkflow: Map<string, { workflow: WorkflowLike; state: WorkflowStateLike }>;
};

export function buildWorkflowMap(workflows: (WorkflowLike | null | undefined)[]): WorkflowMap {
  const map: WorkflowMap = { workflows: new Map(), stateToWorkflow: new Map() };
  for (const workflow of workflows) {
    if (!workflow) continue;
    map.workflows.set(workflow.id, workflow);
    for (const state of workflow.states) map.stateToWorkflow.set(state.id, { workflow, state });
  }
  return map;
}

export function isCanonicalKey(value: unknown): value is CanonicalKey {
  return typeof value === "string" && (CANONICAL_ORDER as readonly string[]).includes(value);
}

/** Heuristic fallback for states that carry no category (legacy columns, imported names). */
export function canonicalFromName(name: string | null | undefined): CanonicalKey {
  const value = (name ?? "").toLowerCase();
  if (value.includes("cancel") || value.includes("duplicate") || value.includes("won't") || value.includes("wont")) return "canceled";
  if (value.includes("done") || value.includes("complete") || value.includes("released") || value.includes("shipped") || value.includes("closed")) return "completed";
  if (value.includes("progress") || value.includes("review") || value.includes("started") || value.includes("doing") || value.includes("qa")) return "started";
  if (value.includes("backlog") || value.includes("triage") || value.includes("icebox")) return "backlog";
  return "unstarted";
}

export type NormalizedStatus = {
  canonicalKey: CanonicalKey;
  canonicalLabel: string;
  nativeStateId: string | null;
  nativeLabel: string;
  boardId: string | null;
  workflowId: string | null;
  workflowName: string | null;
  /** True when the board-native label differs from the canonical label (render a secondary badge). */
  differs: boolean;
};

export type StatusInput = {
  workflowStateId?: string | null;
  workflowStateName?: string | null;
  statusName?: string | null;
  state?: string | null;
  boardId?: string | null;
};

/** Pure: maps any board-native state into its canonical bucket. Never mutates the issue. */
export function normalizeIssueStatus(issue: StatusInput, workflowMap?: WorkflowMap | null): NormalizedStatus {
  const hit = issue.workflowStateId ? workflowMap?.stateToWorkflow.get(issue.workflowStateId) : undefined;
  const nativeLabel = hit?.state.name ?? issue.workflowStateName ?? issue.statusName ?? issue.state ?? "Backlog";
  const canonicalKey = hit && isCanonicalKey(hit.state.category) ? hit.state.category : canonicalFromName(nativeLabel);
  const canonicalLabel = CANONICAL_LABEL[canonicalKey];
  return {
    canonicalKey,
    canonicalLabel,
    nativeStateId: issue.workflowStateId ?? null,
    nativeLabel,
    boardId: issue.boardId ?? null,
    workflowId: hit?.workflow.id ?? null,
    workflowName: hit?.workflow.name ?? null,
    differs: nativeLabel.trim().toLowerCase() !== canonicalLabel.toLowerCase(),
  };
}

export type CanonicalTransition =
  | { ok: true; toStateId: string | null; legacyState: WorkflowState; nativeLabel: string; workflowName: string | null }
  | { ok: false; reason: string };

/**
 * Cross-board drop resolution: dragging into a canonical column picks the issue's own
 * workflow's primary (first ordered) state in that category. If the workflow has no
 * state in that category the move is rejected with an explanation — never a silent
 * write of a foreign state id.
 */
export function resolveCanonicalTransition(issue: StatusInput, target: CanonicalKey, workflowMap?: WorkflowMap | null): CanonicalTransition {
  const hit = issue.workflowStateId ? workflowMap?.stateToWorkflow.get(issue.workflowStateId) : undefined;
  if (!hit) {
    if (issue.workflowStateId) {
      return { ok: false, reason: "This issue's board workflow could not be loaded, so its status can't be mapped safely. Open the issue to change status." };
    }
    // Legacy (workflow-less) issue: the four legacy states map 1:1 except canceled.
    if (target === "canceled") return { ok: false, reason: "This issue's board has no Canceled state. Add one in Settings → Workflows first." };
    return { ok: true, toStateId: null, legacyState: categoryToLegacyState(target), nativeLabel: CANONICAL_LABEL[target], workflowName: null };
  }
  const candidates = hit.workflow.states
    .filter((state) => state.category === target)
    .sort((a, b) => (a.position ?? 0) - (b.position ?? 0));
  const primary = candidates[0];
  if (!primary) {
    const allowed = [...new Set(hit.workflow.states.map((state) => (isCanonicalKey(state.category) ? CANONICAL_LABEL[state.category] : state.name)))].join(", ");
    return {
      ok: false,
      reason: `“${hit.workflow.name}” has no ${CANONICAL_LABEL[target]} state. That board's workflow only allows: ${allowed}.`,
    };
  }
  return { ok: true, toStateId: primary.id, legacyState: categoryToLegacyState(primary.category), nativeLabel: primary.name, workflowName: hit.workflow.name };
}

/** Native drop: only allowed into a state of the issue's own workflow. */
export function resolveNativeTransition(issue: StatusInput, targetStateId: string, workflowMap?: WorkflowMap | null): CanonicalTransition {
  const target = workflowMap?.stateToWorkflow.get(targetStateId);
  if (!target) return { ok: false, reason: "That status column isn't part of a known workflow." };
  const own = issue.workflowStateId ? workflowMap?.stateToWorkflow.get(issue.workflowStateId) : undefined;
  if (own && own.workflow.id !== target.workflow.id) {
    return { ok: false, reason: `“${target.state.name}” belongs to “${target.workflow.name}”, but this issue follows “${own.workflow.name}”. Switch to Unified to move it across boards.` };
  }
  return { ok: true, toStateId: target.state.id, legacyState: categoryToLegacyState(target.state.category), nativeLabel: target.state.name, workflowName: target.workflow.name };
}

/** A surface is "cross-board" when its issues span more than one workflow (or legacy + workflow). */
export function spansMultipleWorkflows(issues: StatusInput[], workflowMap?: WorkflowMap | null): boolean {
  const seen = new Set<string>();
  for (const issue of issues) {
    const hit = issue.workflowStateId ? workflowMap?.stateToWorkflow.get(issue.workflowStateId) : undefined;
    seen.add(hit?.workflow.id ?? (issue.workflowStateId ? "unknown" : "legacy"));
    if (seen.size > 1) return true;
  }
  return false;
}
