export const BOARD_SHORTCUTS = {
  create: "c",
  down: "j",
  up: "k",
  status: "s",
  backlog: "1",
  todo: "2",
  inProgress: "3",
  done: "4",
  palette: "mod+k",
} as const;

export type ShortcutHandler = (event: KeyboardEvent) => void;

const MODIFIERS = new Set(["mod", "cmd", "meta", "ctrl", "shift", "alt"]);
const handlers = new Map<string, Set<ShortcutHandler>>();
let attached = false;

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  const tag = target.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true;
  return Boolean(target.closest("affine-editor-container, [data-editor-root]"));
}

export type SendKeyEvent = {
  key: string;
  shiftKey: boolean;
  metaKey: boolean;
  ctrlKey: boolean;
  altKey: boolean;
  isComposing?: boolean;
};

/** True when this keydown should submit a comment for the saved send-key preference. */
export function matchSendKey(event: SendKeyEvent, pref: "enter" | "shift_enter" | "cmd_enter"): boolean {
  if (event.isComposing || event.key !== "Enter" || event.altKey) return false;
  const mod = event.metaKey || event.ctrlKey;
  if (pref === "enter") return !event.shiftKey && !mod;
  if (pref === "shift_enter") return event.shiftKey && !mod;
  return mod && !event.shiftKey;
}

export function sendKeyHint(pref: "enter" | "shift_enter" | "cmd_enter"): string {
  if (pref === "enter") return "Enter to send";
  if (pref === "shift_enter") return "Shift + Enter to send";
  return "⌘/Ctrl + Enter to send";
}

export function matchChord(event: KeyboardEvent, chord: string): boolean {
  const parts = chord.toLowerCase().split("+").map((part) => part.trim()).filter(Boolean);
  const keyPart = parts.find((part) => !MODIFIERS.has(part));
  if (!keyPart) return false;
  const eventKey = event.key.length === 1 ? event.key.toLowerCase() : event.key.toLowerCase();
  if (eventKey !== keyPart) return false;
  const wantMod = parts.some((part) => part === "mod" || part === "cmd" || part === "meta");
  const wantCtrl = parts.includes("ctrl");
  const wantShift = parts.includes("shift");
  const wantAlt = parts.includes("alt");
  if (wantMod && !(event.metaKey || event.ctrlKey)) return false;
  if (wantCtrl && !event.ctrlKey) return false;
  if (wantShift !== event.shiftKey) return false;
  if (wantAlt !== event.altKey) return false;
  if (!wantMod && !wantCtrl && (event.metaKey || event.ctrlKey)) return false;
  return true;
}

function onKeyDown(event: KeyboardEvent): void {
  const typing = isTypingTarget(event.target);
  for (const [chord, set] of handlers) {
    if (set.size === 0) continue;
    if (typing && !chord.includes("mod") && !chord.includes("cmd") && !chord.includes("meta")) continue;
    if (!matchChord(event, chord)) continue;
    for (const handler of set) handler(event);
  }
}

function ensureListener(): void {
  if (attached || typeof window === "undefined") return;
  attached = true;
  window.addEventListener("keydown", onKeyDown);
}

export function registerShortcut(chord: string, handler: ShortcutHandler): () => void {
  const key = chord.toLowerCase();
  ensureListener();
  let set = handlers.get(key);
  if (!set) {
    set = new Set();
    handlers.set(key, set);
  }
  set.add(handler);
  return () => {
    set?.delete(handler);
  };
}
