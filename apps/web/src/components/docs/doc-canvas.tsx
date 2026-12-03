"use client";

import { MessageSquarePlus } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { BlockSuiteWrapper } from "@/components/editor/blocksuite-wrapper";
import type { EditorMention } from "@/components/editor/blocksuite-editor";
import { Markdown } from "@/components/kanban/markdown";

/** Container blocks span the whole page, so they are never a comment target. */
const STRUCTURAL = /^affine-(page-root|note|surface|surface-void|edgeless-root|frame)$/;
const TRIGGER_WIDTH = 36;
const LEAVE_DELAY_MS = 220;

type HoverState = { id: string; excerpt: string; top: number; right: number; height: number };

export function DocCanvas({
  docId,
  plainText,
  readOnly,
  mentions,
  canComment = false,
  onComment,
}: {
  docId: string;
  plainText: string;
  readOnly: boolean;
  mentions: EditorMention[];
  canComment?: boolean;
  onComment?: (blockId: string, excerpt: string) => void;
}) {
  const frame = useRef<HTMLDivElement>(null);
  const [live, setLive] = useState(false);
  const [editing, setEditing] = useState(false);
  const [hover, setHover] = useState<HoverState | null>(null);
  const leaveTimer = useRef(0);

  const cancelLeave = () => {
    window.clearTimeout(leaveTimer.current);
    leaveTimer.current = 0;
  };
  const scheduleLeave = () => {
    cancelLeave();
    leaveTimer.current = window.setTimeout(() => setHover(null), LEAVE_DELAY_MS);
  };
  useEffect(() => cancelLeave, []);

  return (
    <div
      ref={frame}
      className="relative mt-8"
      onMouseMove={(event) => {
        if (!canComment || !frame.current) return;
        cancelLeave();
        for (const node of event.nativeEvent.composedPath()) {
          if (!(node instanceof HTMLElement)) continue;
          if (node.hasAttribute("data-doc-trigger")) return;
          const id = node.getAttribute("data-block-id");
          if (!id || STRUCTURAL.test(node.tagName.toLowerCase())) continue;
          const rect = node.getBoundingClientRect();
          const frameRect = frame.current.getBoundingClientRect();
          setHover((current) =>
            current && current.id === id
              ? current
              : { id, excerpt: node.textContent?.trim().slice(0, 240) ?? "", top: rect.top - frameRect.top, right: rect.right - frameRect.left, height: rect.height },
          );
          return;
        }
        // Padding or the gap beside a block: keep the current trigger so it can be reached.
      }}
      onMouseLeave={scheduleLeave}
    >
      {!editing && plainText.trim() ? (
        <article className="max-w-3xl">
          {!readOnly ? (
            <button type="button" onClick={() => setEditing(true)} className="mb-3 text-[12px] text-muted-foreground hover:text-foreground">
              Edit
            </button>
          ) : null}
          <Markdown className="text-[15px] leading-7 text-foreground/90">{plainText}</Markdown>
        </article>
      ) : null}
      {!editing && !plainText.trim() && !live ? <p className="text-sm text-muted-foreground">Start writing below.</p> : null}
      <div className={editing || !plainText.trim() ? "mt-2" : "hidden"}>
        {editing ? (
          <button type="button" onClick={() => setEditing(false)} className="mb-3 text-[12px] text-muted-foreground hover:text-foreground">
            Done
          </button>
        ) : null}
        <BlockSuiteWrapper key={editing ? "edit" : "read"} docId={docId} ownerType="doc" ownerId={docId} readOnly={readOnly || !editing} initialText={plainText} mentions={mentions} onLive={() => setLive(true)} />
      </div>
      {canComment && hover ? (
        // The strip touches the block's right edge, so the pointer never crosses dead space on its way to the button.
        <div
          data-doc-trigger
          data-doc-popover
          className="absolute z-10 flex items-start justify-start pl-1.5"
          style={{ top: hover.top, left: hover.right, width: TRIGGER_WIDTH, height: Math.max(hover.height, 28) }}
          onMouseEnter={cancelLeave}
          onMouseLeave={scheduleLeave}
        >
          <button
            type="button"
            title="Comment"
            aria-label="Comment on this block"
            className="flex h-6 w-6 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-white/[0.1] hover:text-foreground"
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => {
              onComment?.(hover.id, hover.excerpt);
              setHover(null);
            }}
          >
            <MessageSquarePlus className="h-4 w-4" />
          </button>
        </div>
      ) : null}
    </div>
  );
}
