"use client";

import { usePreferences } from "@/components/providers/preferences-provider";
import { setViewPreferenceAction } from "@/lib/actions/view-preferences";
import { captureEvent } from "@/lib/analytics/client";
import { useCallback, useLayoutEffect, useRef, useState } from "react";
import { VIEW_PREFS_STORAGE, readViewPrefs, sanitizePreference, type IssueStatusMode, type IssueViewMode, type ViewPreference } from "./view-preferences";

type Resolved = { viewMode: IssueViewMode; statusMode: IssueStatusMode; groupBy: string | null };

function readLocal(contextKey: string): ViewPreference | null {
  try {
    const raw = window.localStorage.getItem(VIEW_PREFS_STORAGE);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    return sanitizePreference(parsed[contextKey]);
  } catch {
    return null;
  }
}

function writeLocal(contextKey: string, pref: ViewPreference) {
  try {
    const raw = window.localStorage.getItem(VIEW_PREFS_STORAGE);
    const parsed = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
    parsed[contextKey] = pref;
    window.localStorage.setItem(VIEW_PREFS_STORAGE, JSON.stringify(parsed));
  } catch {
    /* storage disabled / quota — server copy still persists */
  }
}

function resolve(pref: ViewPreference | null | undefined, defaults: Resolved, allowed: IssueViewMode[]): Resolved {
  return {
    viewMode: pref?.viewMode && allowed.includes(pref.viewMode) ? pref.viewMode : defaults.viewMode,
    statusMode: pref?.statusMode ?? defaults.statusMode,
    groupBy: pref?.groupBy !== undefined ? pref.groupBy : defaults.groupBy,
  };
}

/**
 * Per-user, per-context (`board:<id>`, `team:<id>`, `project:<id>`, `my-issues`, `view:<id>`) view picker state.
 * Server value (user_preferences.ui_state.viewPrefs) renders on first paint; a newer localStorage mirror
 * is applied in a layout effect before paint (zero flicker), and changes sync asynchronously via a server action.
 */
export function useViewPreference(contextKey: string, defaults: Partial<Resolved> & { viewMode: IssueViewMode }, allowed: IssueViewMode[] = ["list", "board", "gantt"]) {
  const { preferences } = usePreferences();
  const base: Resolved = { viewMode: defaults.viewMode, statusMode: defaults.statusMode ?? "unified", groupBy: defaults.groupBy ?? null };
  const serverPref = readViewPrefs(preferences.uiState)[contextKey] ?? null;
  const [state, setState] = useState<Resolved>(() => resolve(serverPref, base, allowed));
  const stamp = useRef(serverPref?.updatedAt ?? 0);
  const keyRef = useRef(contextKey);
  const stateRef = useRef(state);
  stateRef.current = state;

  useLayoutEffect(() => {
    const server = readViewPrefs(preferences.uiState)[contextKey] ?? null;
    const local = readLocal(contextKey);
    const newest = local && local.updatedAt > (server?.updatedAt ?? 0) ? local : server;
    if (keyRef.current !== contextKey || (newest && newest.updatedAt > stamp.current)) {
      keyRef.current = contextKey;
      stamp.current = newest?.updatedAt ?? 0;
      setState(resolve(newest, base, allowed));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [contextKey]);

  const update = useCallback(
    (patch: Partial<Resolved>) => {
      const previous = stateRef.current;
      const next = { ...previous, ...patch };
      if (patch.viewMode && patch.viewMode !== previous.viewMode) {
        const label = patch.viewMode === "board" ? "Board" : patch.viewMode === "list" ? "List" : "Gantt";
        captureEvent("view_switched", { mode: patch.viewMode, label, context: contextKey, kind: "layout" });
      }
      if (patch.statusMode && patch.statusMode !== previous.statusMode) {
        captureEvent("view_switched", { mode: patch.statusMode, label: patch.statusMode === "unified" ? "Unified" : "Native", context: contextKey, kind: "status" });
      }
      stateRef.current = next;
      setState(next);
      const pref: ViewPreference = { ...next, updatedAt: Date.now() };
      stamp.current = pref.updatedAt;
      writeLocal(contextKey, pref);
      void setViewPreferenceAction(contextKey, next).catch(() => {
        /* offline / signed out: the localStorage mirror keeps this device consistent */
      });
    },
    [contextKey],
  );

  return {
    ...state,
    setViewMode: (viewMode: IssueViewMode) => update({ viewMode }),
    setStatusMode: (statusMode: IssueStatusMode) => update({ statusMode }),
    setGroupBy: (groupBy: string | null) => update({ groupBy }),
  };
}
