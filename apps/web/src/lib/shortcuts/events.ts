"use client";

import { useEffect, useRef } from "react";
import type { PickerTarget } from "./definitions";

/** Window events that connect the shortcut manager with the pages and widgets that own the UI. */
export const SHORTCUT_EVENT = "cline:shortcut";
export const OPEN_PALETTE_EVENT = "cline:open-palette";
export const OPEN_SHORTCUTS_EVENT = "cline:open-shortcuts";
export const COMPOSE_EVENT = "cline:compose";
export const COMPOSE_GLOBAL_EVENT = "cline:compose-global";
export const TOGGLE_SIDEBAR_EVENT = "cline:toggle-sidebar";
export const TOGGLE_DETAILS_EVENT = "cline:toggle-details";
export const SHORTCUT_HINT_EVENT = "cline:shortcut-hint";

export type ShortcutEventDetail = { action: PickerTarget };

/**
 * Opens the new-issue modal. Pages that know their own context (the board, for example) listen for the
 * cancelable `cline:compose` event and call `preventDefault()` to open their own pre-filled composer;
 * otherwise the workspace-level composer opens.
 */
export function requestCompose(): void {
  if (typeof window === "undefined") return;
  const unclaimed = window.dispatchEvent(new Event(COMPOSE_EVENT, { cancelable: true }));
  if (unclaimed) window.dispatchEvent(new Event(COMPOSE_GLOBAL_EVENT));
}

export function openCommandMenu(): void {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(OPEN_PALETTE_EVENT));
}

export function openShortcutsSheet(): void {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(OPEN_SHORTCUTS_EVENT));
}

export function showShortcutHint(message: string): void {
  if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent(SHORTCUT_HINT_EVENT, { detail: { message } }));
}

/**
 * Lets a property picker react to its keyboard shortcut. The listener claims the event
 * (`preventDefault`) so the manager knows a picker handled it.
 */
export function useShortcutAction(action: PickerTarget | undefined, handler: () => void): void {
  const ref = useRef(handler);
  ref.current = handler;
  useEffect(() => {
    if (!action) return;
    function onShortcut(event: Event) {
      const detail = (event as CustomEvent<ShortcutEventDetail>).detail;
      if (detail?.action !== action) return;
      event.preventDefault();
      ref.current();
    }
    window.addEventListener(SHORTCUT_EVENT, onShortcut);
    return () => window.removeEventListener(SHORTCUT_EVENT, onShortcut);
  }, [action]);
}
