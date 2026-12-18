"use client";

import { NewIssueDialog } from "@/components/issues/new-issue-dialog";
import { GO_ROUTES, type PickerTarget, type ShortcutId } from "@/lib/shortcuts/definitions";
import {
  COMPOSE_GLOBAL_EVENT,
  OPEN_PALETTE_EVENT,
  OPEN_SHORTCUTS_EVENT,
  SHORTCUT_EVENT,
  TOGGLE_DETAILS_EVENT,
  TOGGLE_SIDEBAR_EVENT,
  requestCompose,
} from "@/lib/shortcuts/events";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { CommandMenu } from "./command-menu";
import { ShortcutsDialog } from "./shortcuts-dialog";

const CHORD_TIMEOUT_MS = 1500;

const ROW = "[data-issue-row]";
const ROW_FOCUS = "[data-issue-row][data-kbd-focus='true']";
/** Inline property triggers inside an issue list row (see my-issues/row-popovers). */
const ROW_TRIGGER: Record<PickerTarget, string> = {
  status: "button[aria-label^='Change status']",
  priority: "button[aria-label^='Change priority']",
  labels: "button[aria-label^='Change labels']",
  assignee: "button[aria-label^='Assign']",
  "due-date": "button[aria-label^='Change due date']",
  project: "button[aria-label^='Change project']",
  estimate: "button[aria-label^='Change estimate']",
};

const EDITOR = "affine-editor-container, [data-editor-root], .cline-editor";
const EDITABLE = `input, textarea, select, [contenteditable]:not([contenteditable='false']), [role='textbox'], ${EDITOR}`;
const OVERLAY = "[role='dialog'], [role='alertdialog'], [role='menu']";

function elementOf(target: EventTarget | null): HTMLElement | null {
  return target instanceof HTMLElement ? target : null;
}

function isEditable(target: EventTarget | null): boolean {
  const element = elementOf(target);
  if (!element) return false;
  return element.isContentEditable || Boolean(element.closest(EDITABLE));
}

function inEditor(target: EventTarget | null): boolean {
  return Boolean(elementOf(target)?.closest(EDITOR));
}

function overlayOpen(): boolean {
  return Boolean(document.querySelector(OVERLAY));
}

function listRows(): HTMLElement[] {
  return Array.from(document.querySelectorAll<HTMLElement>(ROW)).filter((row) => row.offsetParent !== null);
}

function focusedRow(): HTMLElement | null {
  const row = document.querySelector<HTMLElement>(ROW_FOCUS);
  return row && row.isConnected ? row : null;
}

function clearRowFocus(): void {
  for (const row of document.querySelectorAll<HTMLElement>(ROW_FOCUS)) delete row.dataset.kbdFocus;
}

function focusRow(row: HTMLElement): void {
  clearRowFocus();
  row.dataset.kbdFocus = "true";
  row.scrollIntoView({ block: "nearest" });
}

/** Rows ticked through the My issues checkboxes: that list owns its own bulk shortcuts. */
function hasSelectedRows(): boolean {
  return Boolean(document.querySelector("[role='checkbox'][aria-label='Select issue'][aria-checked='true']"));
}

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const area = document.createElement("textarea");
    area.value = text;
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand("copy");
    area.remove();
    return ok;
  }
}

/**
 * Workspace keyboard shortcut manager (Linear style). One window `keydown` listener owns every global shortcut,
 * the `G` navigation chords, issue-list focus and the property-picker shortcuts, and also renders the command
 * menu, the `?` sheet and the workspace-level new-issue modal.
 */
export function ShortcutsProvider({ actorName }: { actorName: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const [palette, setPalette] = useState(false);
  const [sheet, setSheet] = useState(false);
  const [composer, setComposer] = useState(false);
  const [hint, setHint] = useState<string | null>(null);
  const chord = useRef<number | null>(null);
  const hintTimer = useRef<number | null>(null);
  const paletteOpen = useRef(false);
  paletteOpen.current = palette;

  const flash = useCallback((message: string | null, ms = CHORD_TIMEOUT_MS) => {
    if (hintTimer.current) window.clearTimeout(hintTimer.current);
    setHint(message);
    if (message) hintTimer.current = window.setTimeout(() => setHint(null), ms);
  }, []);

  useEffect(() => {
    const open = () => setPalette(true);
    const openSheet = () => setSheet(true);
    const openComposer = () => setComposer(true);
    window.addEventListener(OPEN_PALETTE_EVENT, open);
    window.addEventListener(OPEN_SHORTCUTS_EVENT, openSheet);
    window.addEventListener(COMPOSE_GLOBAL_EVENT, openComposer);
    return () => {
      window.removeEventListener(OPEN_PALETTE_EVENT, open);
      window.removeEventListener(OPEN_SHORTCUTS_EVENT, openSheet);
      window.removeEventListener(COMPOSE_GLOBAL_EVENT, openComposer);
    };
  }, []);

  // The keyboard-focused list row belongs to one page; drop it when the route changes.
  useEffect(() => {
    clearRowFocus();
  }, [pathname]);

  // Capture ⌘K before the document editor, which uses that chord for links. ⌘⇧K inserts the link instead.
  useEffect(() => {
    function onCapture(event: KeyboardEvent) {
      if (event.isComposing || event.key === "Process") return;
      const mod = event.metaKey || event.ctrlKey;
      if (!mod || event.altKey || event.key.toLowerCase() !== "k") return;
      if (event.shiftKey) {
        if (!inEditor(event.target)) return;
        const editor = document.querySelector("affine-editor-container") as {
          host?: { command?: { chain?: () => { toggleLink?: () => { run: () => void } } } };
        } | null;
        const chain = editor?.host?.command?.chain?.();
        if (!chain?.toggleLink) return;
        event.preventDefault();
        event.stopPropagation();
        chain.toggleLink().run();
        return;
      }
      if (!paletteOpen.current && hasSelectedRows()) return;
      event.preventDefault();
      event.stopPropagation();
      setPalette((value) => !value);
    }
    window.addEventListener("keydown", onCapture, true);
    return () => window.removeEventListener("keydown", onCapture, true);
  }, []);

  useEffect(() => {
    function cancelChord() {
      if (chord.current) window.clearTimeout(chord.current);
      chord.current = null;
      flash(null);
    }

    function moveRow(delta: 1 | -1): boolean {
      const rows = listRows();
      if (rows.length === 0) return false;
      const current = focusedRow();
      const index = current ? rows.indexOf(current) : -1;
      const next = index < 0 ? (delta > 0 ? rows[0]! : rows[rows.length - 1]!) : rows[Math.min(rows.length - 1, Math.max(0, index + delta))]!;
      focusRow(next);
      return true;
    }

    function openRow(): boolean {
      const row = focusedRow();
      if (!row) return false;
      const link = row.querySelector<HTMLAnchorElement>("a[href^='/issues/']");
      if (link) link.click();
      else row.click();
      return true;
    }

    function selectRow(): boolean {
      const row = focusedRow();
      const box = row?.querySelector<HTMLElement>("[role='checkbox'][aria-label='Select issue']");
      if (!box) return false;
      box.click();
      return true;
    }

    /** Opens a property picker: the issue page's pickers claim the event, otherwise the focused list row's inline popover opens. */
    function pick(action: PickerTarget): boolean {
      const unclaimed = window.dispatchEvent(new CustomEvent(SHORTCUT_EVENT, { detail: { action }, cancelable: true }));
      if (!unclaimed) return true;
      if (hasSelectedRows()) return false;
      const trigger = focusedRow()?.querySelector<HTMLElement>(ROW_TRIGGER[action]);
      if (!trigger) return false;
      trigger.click();
      return true;
    }

    async function copyIssue(kind: "id" | "url"): Promise<boolean> {
      const key = document.querySelector<HTMLElement>("[data-issue-key]")?.dataset.issueKey;
      if (!key) return false;
      const ok = await copyText(kind === "id" ? key : `${window.location.origin}/issues/${key}`);
      flash(ok ? (kind === "id" ? `Copied ${key}` : `Copied link to ${key}`) : "Could not copy to the clipboard", 1800);
      return true;
    }

    /** Every shortcut id must be listed here; entries marked external are implemented by the owning page. */
    const handlers: Record<ShortcutId, ((event: KeyboardEvent) => boolean) | "external"> = {
      palette: () => (setPalette((value) => !value), true),
      "create-issue": () => (requestCompose(), true),
      search: () => {
        const field = document.querySelector<HTMLInputElement>("input[name='q'], [data-search-input]");
        if (field) field.focus();
        else router.push("/search");
        return true;
      },
      shortcuts: () => (setSheet(true), true),
      "toggle-sidebar": () => (window.dispatchEvent(new Event(TOGGLE_SIDEBAR_EVENT)), true),
      escape: "external",
      "go-inbox": () => (router.push(GO_ROUTES.i!.href), true),
      "go-my-issues": () => (router.push(GO_ROUTES.m!.href), true),
      "go-projects": () => (router.push(GO_ROUTES.p!.href), true),
      "go-views": () => (router.push(GO_ROUTES.v!.href), true),
      "go-docs": () => (router.push(GO_ROUTES.d!.href), true),
      "go-settings": () => (router.push(GO_ROUTES.s!.href), true),
      "list-down": () => moveRow(1),
      "list-up": () => moveRow(-1),
      "open-issue": openRow,
      "select-issue": selectRow,
      "set-status": () => pick("status"),
      "set-priority": () => pick("priority"),
      "set-labels": () => pick("labels"),
      "set-assignee": () => pick("assignee"),
      "set-due-date": () => pick("due-date"),
      "set-project": () => pick("project"),
      "set-estimate": () => pick("estimate"),
      "toggle-details": () => {
        if (!document.querySelector("[data-issue-key]")) return false;
        window.dispatchEvent(new Event(TOGGLE_DETAILS_EVENT));
        return true;
      },
      "copy-issue-id": () => {
        if (!document.querySelector("[data-issue-key]")) return false;
        void copyIssue("id");
        return true;
      },
      "copy-issue-url": () => {
        if (!document.querySelector("[data-issue-key]")) return false;
        void copyIssue("url");
        return true;
      },
      "board-status": "external",
      "board-set-status": "external",
      "inbox-done": "external",
      "inbox-read": "external",
    };

    function run(id: ShortcutId, event: KeyboardEvent): boolean {
      const handler = handlers[id];
      if (handler === "external") return false;
      const handled = handler(event);
      if (handled) event.preventDefault();
      return handled;
    }

    function onKeyDown(event: KeyboardEvent) {
      if (event.defaultPrevented || event.isComposing || event.key === "Process") return;
      const key = event.key;
      const lower = key.toLowerCase();
      const mod = event.metaKey || event.ctrlKey;

      if (key === "Escape") {
        cancelChord();
        const target = elementOf(event.target);
        if (overlayOpen()) return;
        if (target && isEditable(target) && !inEditor(target)) {
          target.blur();
          return;
        }
        clearRowFocus();
        return;
      }

      if (isEditable(event.target) || overlayOpen()) {
        if (chord.current) cancelChord();
        return;
      }

      if (mod && !event.altKey) {
        if (event.code === "Period" && !event.shiftKey) run("copy-issue-id", event);
        else if (event.code === "Comma" && event.shiftKey) run("copy-issue-url", event);
        return;
      }
      if (event.altKey) return;

      if (chord.current) {
        const route = event.shiftKey ? undefined : GO_ROUTES[lower];
        cancelChord();
        if (route) {
          event.preventDefault();
          run(route.id, event);
        }
        return;
      }

      if (key === "?" || (event.code === "Slash" && event.shiftKey)) return void run("shortcuts", event);
      if (event.shiftKey) {
        if (lower === "d") return void run("set-due-date", event);
        if (lower === "p") return void run("set-project", event);
        if (lower === "e") return void run("set-estimate", event);
        return;
      }

      switch (lower) {
        case "g":
          event.preventDefault();
          chord.current = window.setTimeout(cancelChord, CHORD_TIMEOUT_MS);
          flash("G then  I Inbox · M My issues · P Projects · V Views · D Documents · S Settings", CHORD_TIMEOUT_MS);
          return;
        case "c":
          return void run("create-issue", event);
        case "/":
          return void run("search", event);
        case "[":
          return void run("toggle-sidebar", event);
        case "]":
          return void run("toggle-details", event);
        case "j":
        case "arrowdown":
          return void run("list-down", event);
        case "k":
        case "arrowup":
          return void run("list-up", event);
        case "o":
          return void run("open-issue", event);
        case "enter": {
          const active = document.activeElement;
          if (active && active !== document.body && active !== document.documentElement) return;
          return void run("open-issue", event);
        }
        case "x":
          return void run("select-issue", event);
        case "s":
          return void run("set-status", event);
        case "p":
          return void run("set-priority", event);
        case "l":
          return void run("set-labels", event);
        case "a":
          return void run("set-assignee", event);
        default:
      }
    }

    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      if (chord.current) window.clearTimeout(chord.current);
    };
  }, [router, flash]);

  const projectId = /^\/projects\/([^/]+)/.exec(pathname)?.[1];
  const cycleId = /^\/cycles\/([^/]+)/.exec(pathname)?.[1];

  return (
    <>
      <CommandMenu open={palette} onOpenChange={setPalette} />
      <ShortcutsDialog open={sheet} onOpenChange={setSheet} />
      <NewIssueDialog open={composer} onOpenChange={setComposer} projectId={projectId && projectId !== "new" ? projectId : null} cycleId={cycleId && cycleId !== "new" ? cycleId : null} actorName={actorName} />
      {hint ? (
        <div aria-live="polite" data-shortcut-hint className="pointer-events-none fixed inset-x-0 bottom-6 z-[60] flex justify-center">
          <div className="rounded-lg border border-white/[0.1] bg-surface-hover px-3 py-1.5 text-[12.5px] text-foreground shadow-2xl">{hint}</div>
        </div>
      ) : null}
    </>
  );
}
