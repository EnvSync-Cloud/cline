"use server";

import { getPreferences, listWorkflows, updatePreferences } from "@cline/db";
import { actor } from "../action-context";
import { VIEW_PREFS_KEY, isContextKey, prunePrefs, readViewPrefs, sanitizePreference, type ViewPreference } from "../view-preferences";

/**
 * Upserts one `(user, contextKey)` view preference inside `user_preferences.ui_state.viewPrefs`.
 * Merges per key on the server so a change on Board A never touches Board B's saved layout.
 * Deliberately does not revalidate: the client already holds the optimistic value.
 */
export async function setViewPreferenceAction(contextKey: string, patch: Omit<ViewPreference, "updatedAt">): Promise<ViewPreference> {
  const user = await actor();
  if (!isContextKey(contextKey)) throw new Error("Invalid view context.");
  const current = await getPreferences(user.id);
  const prefs = readViewPrefs(current.uiState);
  const merged = sanitizePreference({ ...prefs[contextKey], ...patch, updatedAt: Date.now() });
  if (!merged) throw new Error("Invalid view preference.");
  prefs[contextKey] = merged;
  await updatePreferences(user.id, { uiState: { [VIEW_PREFS_KEY]: prunePrefs(prefs) } });
  return merged;
}

export async function getViewPreferenceAction(contextKey: string): Promise<ViewPreference | null> {
  const user = await actor();
  if (!isContextKey(contextKey)) return null;
  const current = await getPreferences(user.id);
  return readViewPrefs(current.uiState)[contextKey] ?? null;
}

/** Minimal workflow index for cross-board canonical status resolution (ids, names, categories, order). */
export async function loadWorkflowIndexAction(): Promise<{ id: string; name: string; states: { id: string; name: string; category: string; position: number }[] }[]> {
  await actor();
  const workflows = await listWorkflows();
  return workflows.map((workflow) => ({
    id: workflow.id,
    name: workflow.name,
    states: workflow.states.map((state) => ({ id: state.id, name: state.name, category: state.category, position: state.position })),
  }));
}
