import { categoryToLegacyState, LEGACY_STATE_TO_CATEGORY, type WorkflowState } from "@cline/config/constants";

export { categoryToLegacyState };

export type TransitionEdge = { fromStateId: string; toStateId: string };

export function canTransition(transitions: TransitionEdge[], fromStateId: string | null, toStateId: string): boolean {
  if (!fromStateId || fromStateId === toStateId) return true;
  return transitions.some((edge) => edge.fromStateId === fromStateId && edge.toStateId === toStateId);
}

/** A state id from another workflow is not a node in this graph, so the issue may enter any state. */
export function canMoveToState(states: { id: string }[], transitions: TransitionEdge[], fromStateId: string | null, toStateId: string): boolean {
  if (!fromStateId || !states.some((state) => state.id === fromStateId)) return true;
  return canTransition(transitions, fromStateId, toStateId);
}

export function pickStateForLegacy<T extends { id: string; name: string; category: string; isInitial?: boolean }>(states: T[], legacy: WorkflowState): T | null {
  const category = LEGACY_STATE_TO_CATEGORY[legacy];
  return (
    states.find((state) => state.name === legacy) ??
    states.find((state) => state.category === category) ??
    states.find((state) => state.isInitial) ??
    states[0] ??
    null
  );
}
