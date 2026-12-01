// TODO: global keyboard shortcut registry & chord matcher.
// Required shortcuts: `c`, `j/k`, `s`, `1–4`, `Cmd+K` (command palette).
// Left for local Grok CLI TeachX. Do not implement the registry or listeners here.

export type ShortcutHandler = (event: KeyboardEvent) => void;

export function registerShortcut(_chord: string, _handler: ShortcutHandler): () => void {
  throw new Error("Not implemented: global keyboard shortcut registry");
}

export function matchChord(_event: KeyboardEvent, _chord: string): boolean {
  throw new Error("Not implemented: keyboard chord matcher");
}
