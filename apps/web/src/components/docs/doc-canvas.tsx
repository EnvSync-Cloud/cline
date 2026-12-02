"use client";

import { useRef, useState } from "react";
import { BlockSuiteWrapper } from "@/components/editor/blocksuite-wrapper";
import type { EditorMention } from "@/components/editor/blocksuite-editor";
import { publishBlockSelection } from "@/components/docs/doc-events";

export function DocCanvas({
  docId,
  plainText,
  readOnly,
  mentions,
  canComment = false,
}: {
  docId: string;
  plainText: string;
  readOnly: boolean;
  mentions: EditorMention[];
  canComment?: boolean;
}) {
  const frame = useRef<HTMLDivElement>(null);
  const [live, setLive] = useState(false);
  const [hover, setHover] = useState<{ id: string; excerpt: string; top: number } | null>(null);

  return (
    <div
      ref={frame}
      className="relative mt-8"
      onMouseMove={(event) => {
        if (!canComment || !frame.current) return;
        const path = event.nativeEvent.composedPath();
        for (const node of path) {
          if (!(node instanceof HTMLElement)) continue;
          const id = node.getAttribute("data-block-id");
          if (!id) continue;
          const top = node.getBoundingClientRect().top - frame.current.getBoundingClientRect().top;
          const excerpt = node.textContent?.trim().slice(0, 240) ?? "";
          setHover({ id, excerpt, top });
          return;
        }
      }}
      onMouseLeave={() => setHover(null)}
    >
      {!live && plainText.trim() ? <article className="max-w-2xl whitespace-pre-wrap text-[15px] leading-7 text-foreground/90">{plainText}</article> : null}
      {!live && !plainText.trim() ? <p className="text-sm text-muted-foreground">Start writing below.</p> : null}
      <div className={live ? "mt-2" : "mt-6"}>
        <BlockSuiteWrapper docId={docId} ownerType="doc" ownerId={docId} readOnly={readOnly} initialText={plainText} mentions={mentions} onLive={() => setLive(true)} />
      </div>
      {canComment && hover ? (
        <button
          type="button"
          className="absolute -left-1 z-10 -translate-x-full rounded-md border border-border bg-popover px-2 py-1 text-[11px] text-muted-foreground shadow-sm hover:text-foreground"
          style={{ top: hover.top }}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => publishBlockSelection({ docId, blockId: hover.id, excerpt: hover.excerpt, open: true })}
        >
          Comment
        </button>
      ) : null}
    </div>
  );
}
