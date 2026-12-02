/**
 * Single source of truth for every keyboard shortcut in the web app.
 *
 * The manager (`components/shortcuts/shortcuts-provider.tsx`) implements a handler for every
 * `ShortcutId` below (its handler table is typed exhaustively), and the `?` sheet renders this
 * list, so a shortcut can never be displayed without being wired.
 */

export type ShortcutGroup = "General" | "Navigation" | "Issues" | "Board" | "Inbox";

/** One way to trigger a shortcut. `mod` renders as ⌘ on macOS and Ctrl elsewhere. */
export type ShortcutCombo = { keys: string[]; sequence?: boolean };

export type ShortcutId =
  | "palette"
  | "create-issue"
  | "search"
  | "shortcuts"
  | "toggle-sidebar"
  | "escape"
  | "go-inbox"
  | "go-my-issues"
  | "go-projects"
  | "go-views"
  | "go-docs"
  | "go-settings"
  | "list-down"
  | "list-up"
  | "open-issue"
  | "select-issue"
  | "set-status"
  | "set-priority"
  | "set-labels"
  | "set-assignee"
  | "set-due-date"
  | "set-project"
  | "set-estimate"
  | "toggle-details"
  | "copy-issue-id"
  | "copy-issue-url"
  | "board-status"
  | "board-set-status"
  | "inbox-done"
  | "inbox-read";

export type ShortcutDefinition = {
  id: ShortcutId;
  group: ShortcutGroup;
  label: string;
  combos: ShortcutCombo[];
  /** Short note on where the shortcut applies, shown muted under the label. */
  scope?: string;
};

const seq = (...keys: string[]): ShortcutCombo => ({ keys, sequence: true });
const one = (...keys: string[]): ShortcutCombo => ({ keys });

export const SHORTCUTS: ShortcutDefinition[] = [
  { id: "palette", group: "General", label: "Open command menu", combos: [one("mod", "K")] },
  { id: "create-issue", group: "General", label: "Create new issue", combos: [one("C")] },
  { id: "search", group: "General", label: "Search", combos: [one("/")] },
  { id: "shortcuts", group: "General", label: "Show keyboard shortcuts", combos: [one("?")] },
  { id: "toggle-sidebar", group: "General", label: "Toggle sidebar", combos: [one("[")] },
  { id: "escape", group: "General", label: "Close dialog, blur field or clear selection", combos: [one("Esc")] },

  { id: "go-inbox", group: "Navigation", label: "Go to Inbox", combos: [seq("G", "I")] },
  { id: "go-my-issues", group: "Navigation", label: "Go to My issues", combos: [seq("G", "M")] },
  { id: "go-projects", group: "Navigation", label: "Go to Projects", combos: [seq("G", "P")] },
  { id: "go-views", group: "Navigation", label: "Go to Views", combos: [seq("G", "V")] },
  { id: "go-docs", group: "Navigation", label: "Go to Documents", combos: [seq("G", "D")] },
  { id: "go-settings", group: "Navigation", label: "Go to Settings", combos: [seq("G", "S")] },
  { id: "list-down", group: "Navigation", label: "Move down", combos: [one("J"), one("↓")], scope: "Lists (J also on board and inbox; arrows on lists only)" },
  { id: "list-up", group: "Navigation", label: "Move up", combos: [one("K"), one("↑")], scope: "Lists (K also on board and inbox; arrows on lists only)" },
  { id: "open-issue", group: "Navigation", label: "Open focused issue", combos: [one("Enter"), one("O")], scope: "Lists (Enter also on the board)" },

  { id: "select-issue", group: "Issues", label: "Select focused issue", combos: [one("X")], scope: "My issues list" },
  { id: "set-status", group: "Issues", label: "Change status", combos: [one("S")], scope: "Issue page or focused row" },
  { id: "set-priority", group: "Issues", label: "Change priority", combos: [one("P")], scope: "Issue page or focused row" },
  { id: "set-labels", group: "Issues", label: "Change labels", combos: [one("L")], scope: "Issue page or focused row" },
  { id: "set-assignee", group: "Issues", label: "Assign to…", combos: [one("A")], scope: "Issue page or focused row" },
  { id: "set-due-date", group: "Issues", label: "Set due date", combos: [one("shift", "D")], scope: "Issue page or focused row" },
  { id: "set-project", group: "Issues", label: "Add to project", combos: [one("shift", "P")], scope: "Issue page or focused row" },
  { id: "set-estimate", group: "Issues", label: "Set estimate", combos: [one("shift", "E")], scope: "Issue page or focused row" },
  { id: "toggle-details", group: "Issues", label: "Toggle details panel", combos: [one("]")], scope: "Issue page" },
  { id: "copy-issue-id", group: "Issues", label: "Copy issue ID", combos: [one("mod", ".")], scope: "Issue page" },
  { id: "copy-issue-url", group: "Issues", label: "Copy issue URL", combos: [one("mod", "shift", ",")], scope: "Issue page" },

  { id: "board-status", group: "Board", label: "Move selected card to the next column", combos: [one("S")], scope: "Board" },
  { id: "board-set-status", group: "Board", label: "Move selected card to a column", combos: [one("1–4")], scope: "Board" },
  { id: "inbox-done", group: "Inbox", label: "Mark selected notification done", combos: [one("E")], scope: "Inbox" },
  { id: "inbox-read", group: "Inbox", label: "Toggle read on selected notification", combos: [one("U")], scope: "Inbox" },
];

/** Targets the issue property pickers listen for via the `cline:shortcut` event. */
export type PickerTarget = "status" | "priority" | "labels" | "assignee" | "due-date" | "project" | "estimate";

export const GO_ROUTES: Record<string, { id: ShortcutId; href: string; label: string }> = {
  i: { id: "go-inbox", href: "/inbox", label: "Inbox" },
  m: { id: "go-my-issues", href: "/my-issues", label: "My issues" },
  p: { id: "go-projects", href: "/projects", label: "Projects" },
  v: { id: "go-views", href: "/views", label: "Views" },
  d: { id: "go-docs", href: "/docs", label: "Documents" },
  s: { id: "go-settings", href: "/settings", label: "Settings" },
};

export function shortcutById(id: ShortcutId): ShortcutDefinition {
  const found = SHORTCUTS.find((item) => item.id === id);
  if (!found) throw new Error(`Unknown shortcut ${id}`);
  return found;
}

export function isMacPlatform(): boolean {
  if (typeof navigator === "undefined") return false;
  return /Mac|iPhone|iPad/i.test(navigator.platform || navigator.userAgent);
}

const KEY_GLYPH_MAC: Record<string, string> = { mod: "⌘", shift: "⇧", alt: "⌥" };
const KEY_GLYPH_OTHER: Record<string, string> = { mod: "Ctrl", shift: "Shift", alt: "Alt" };

export function keyGlyph(key: string, mac: boolean): string {
  return (mac ? KEY_GLYPH_MAC : KEY_GLYPH_OTHER)[key] ?? key;
}

/** Compact text form used by the command menu rows, for example "G then I" or "⌘ K". */
export function comboText(combo: ShortcutCombo, mac: boolean): string {
  const parts = combo.keys.map((key) => keyGlyph(key, mac));
  return combo.sequence ? parts.join(" then ") : parts.join(mac ? " " : "+");
}
