"use client";

import { useDisplayName } from "@/components/providers/preferences-provider";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type FocusEvent, type KeyboardEvent, type ReactNode, type RefObject, type SyntheticEvent } from "react";
import { useMentionMembers } from "./mention-provider";
import { MentionPicker } from "./mention-picker";
import { filterMembers, findMentionQuery, mentionHandle, type MentionMember } from "./mention-utils";

/**
 * Adds the Linear-style `@` member picker to a controlled `<textarea>`.
 *
 * - Spread `handlers` on the textarea and call `onKeyDown(event)` first in your own key handler; when it returns
 *   `true` the key was consumed by the picker (arrows, Enter/Tab, Escape) and must not be handled again.
 * - Render `picker` inside a `relative` wrapper that contains the textarea.
 * - Mentions are stored as plain `@handle` text (email local part, or the full email on a clash), which is what
 *   `mentionUserIds` in @cline/db parses to notify the mentioned member.
 */
export function useMentionInput({ areaRef, value, setValue }: { areaRef: RefObject<HTMLTextAreaElement | null>; value: string; setValue: (next: string) => void }) {
  const members = useMentionMembers();
  const nameOf = useDisplayName();
  const [caret, setCaret] = useState(0);
  const [focused, setFocused] = useState(false);
  const [dismissed, setDismissed] = useState<number | null>(null);
  const [index, setIndex] = useState(0);
  const pendingCaret = useRef<number | null>(null);
  const [placement, setPlacement] = useState<"up" | "down">("down");

  const query = useMemo(() => findMentionQuery(value, caret), [value, caret]);
  const active = query && dismissed !== query.start ? query : null;
  const matches = useMemo(() => (active ? filterMembers(members, active.query) : []), [active, members]);
  const open = focused && matches.length > 0;
  const activeQuery = active?.query;

  // After a pick the new value is committed first; then the caret moves to just after the inserted mention.
  useLayoutEffect(() => {
    const el = areaRef.current;
    if (!el) return;
    if (pendingCaret.current !== null && el.value === value) {
      const position = pendingCaret.current;
      pendingCaret.current = null;
      el.focus();
      el.setSelectionRange(position, position);
      setCaret(position);
    } else if (document.activeElement === el) {
      setCaret(el.selectionStart ?? 0);
    }
  }, [value, areaRef]);

  useEffect(() => setIndex(0), [activeQuery]);
  useEffect(() => {
    if (!query) setDismissed(null);
  }, [query]);

  useLayoutEffect(() => {
    if (!open) return;
    const rect = areaRef.current?.getBoundingClientRect();
    if (!rect) return;
    const below = window.innerHeight - rect.bottom;
    setPlacement(below < 270 && rect.top > below ? "up" : "down");
  }, [open, areaRef]);

  // Escape closes only the picker: intercept before dialogs and global shortcuts see it.
  useEffect(() => {
    if (!open || !active) return;
    const start = active.start;
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      setDismissed(start);
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [open, active]);

  const pick = useCallback(
    (member: MentionMember) => {
      if (!active) return;
      const handle = mentionHandle(member, members);
      const spaced = /^\s/.test(value.slice(active.end)) ? `@${handle}` : `@${handle} `;
      const next = value.slice(0, active.start) + spaced + value.slice(active.end);
      const position = active.start + spaced.length;
      pendingCaret.current = position;
      setValue(next);
      setCaret(position);
    },
    [active, members, value, setValue],
  );

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>): boolean => {
    if (!open || event.nativeEvent.isComposing) return false;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const step = event.key === "ArrowDown" ? 1 : -1;
      setIndex((current) => (current + step + matches.length) % matches.length);
      return true;
    }
    if ((event.key === "Enter" || event.key === "Tab") && !event.shiftKey) {
      event.preventDefault();
      event.stopPropagation();
      const member = matches[Math.min(index, matches.length - 1)];
      if (member) pick(member);
      return true;
    }
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      if (active) setDismissed(active.start);
      return true;
    }
    return false;
  };

  const handlers = {
    onSelect: (event: SyntheticEvent<HTMLTextAreaElement>) => setCaret(event.currentTarget.selectionStart ?? 0),
    onFocus: (event: FocusEvent<HTMLTextAreaElement>) => {
      setFocused(true);
      setCaret(event.currentTarget.selectionStart ?? 0);
    },
    onBlur: () => setFocused(false),
  };

  const picker: ReactNode = open ? <MentionPicker members={matches} activeIndex={Math.min(index, matches.length - 1)} nameOf={nameOf} placement={placement} onPick={pick} onHover={setIndex} /> : null;

  return { handlers, onKeyDown, picker, open };
}
