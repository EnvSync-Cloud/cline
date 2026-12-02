"use client";

import type { DocCommentRecord } from "@cline/db";
import { Avatar, AvatarFallback, Button, EmojiText, Sheet, SheetClose, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@cline/ui";
import { useDisplayName } from "@/components/providers/preferences-provider";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createCommentAction, resolveCommentAction } from "@/lib/actions";
import { BLOCK_SELECTION_EVENT, type BlockSelectionDetail } from "./doc-events";

function initials(name: string): string {
  const parts = name.split(/[\s@._-]+/).filter(Boolean);
  return (`${parts[0]?.[0] ?? ""}${parts[1]?.[0] ?? ""}` || name.slice(0, 1) || "?").toUpperCase();
}

export function DocReview({
  docId,
  comments,
  canComment,
  open,
  onOpenChange,
}: {
  docId: string;
  comments: DocCommentRecord[];
  canComment: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const router = useRouter();
  const nameOf = useDisplayName();
  const [blockId, setBlockId] = useState("");
  const [excerpt, setExcerpt] = useState("");
  const [excerpts, setExcerpts] = useState<Record<string, string>>({});
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const onSelect = (event: Event) => {
      const detail = (event as CustomEvent<BlockSelectionDetail>).detail;
      if (!detail || detail.docId !== docId) return;
      if (detail.excerpts) setExcerpts((current) => ({ ...current, ...detail.excerpts }));
      if (!detail.blockId) return;
      setBlockId(detail.blockId);
      setExcerpt(detail.excerpt || "");
      if (detail.open) onOpenChange(true);
    };
    window.addEventListener(BLOCK_SELECTION_EVENT, onSelect);
    return () => window.removeEventListener(BLOCK_SELECTION_EVENT, onSelect);
  }, [docId, onOpenChange]);

  function quoteFor(comment: DocCommentRecord): string {
    return comment.excerpt || excerpts[comment.blockId] || "Block text unavailable";
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="max-w-md">
        <SheetHeader>
          <div>
            <SheetTitle>Comments</SheetTitle>
            <SheetDescription>{comments.length === 1 ? "1 thread" : `${comments.length} threads`}</SheetDescription>
          </div>
          <SheetClose className="rounded-md px-2 py-1 text-xs text-muted-foreground hover:bg-accent hover:text-foreground">Esc</SheetClose>
        </SheetHeader>
        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
          <ul className="flex flex-col gap-2">
            {comments.length === 0 ? <li className="rounded-md border border-dashed border-border px-3 py-4 text-xs text-muted-foreground">No comments yet.</li> : null}
            {comments.map((comment) => {
              const author = nameOf({ name: comment.authorName, email: comment.authorEmail });
              return (
                <li key={comment.id} className={`rounded-md border border-border bg-card/60 p-2.5 text-xs ${comment.resolvedAt ? "opacity-60" : ""}`}>
                  <blockquote className="border-l-2 border-primary/50 pl-2 text-[11px] leading-relaxed text-muted-foreground">{quoteFor(comment)}</blockquote>
                  <EmojiText text={comment.body} className="mt-2 block whitespace-pre-wrap leading-relaxed" />
                  <div className="mt-2 flex items-center justify-between gap-2 text-[10px] text-muted-foreground">
                    <span className="flex min-w-0 items-center gap-1.5">
                      <Avatar className="h-4 w-4">
                        <AvatarFallback>{initials(author)}</AvatarFallback>
                      </Avatar>
                      <span className="truncate">
                        {author}
                        {comment.resolvedAt ? " · resolved" : ""}
                      </span>
                    </span>
                    {canComment ? (
                      <button
                        type="button"
                        className="rounded px-1.5 py-0.5 hover:bg-accent hover:text-foreground"
                        onClick={() => void resolveCommentAction(docId, comment.id, !comment.resolvedAt).then(() => router.refresh())}
                      >
                        {comment.resolvedAt ? "Reopen" : "Resolve"}
                      </button>
                    ) : null}
                  </div>
                </li>
              );
            })}
          </ul>
          {canComment ? (
            <form
              className="mt-3 rounded-lg border border-border bg-card/40 p-2"
              onSubmit={(event) => {
                event.preventDefault();
                if (!blockId || !body.trim() || busy) return;
                setBusy(true);
                void createCommentAction(docId, blockId, body, excerpt || excerpts[blockId] || "")
                  .then(() => {
                    setBody("");
                    router.refresh();
                  })
                  .finally(() => setBusy(false));
              }}
            >
              <p className="text-[11px] text-muted-foreground">{blockId ? excerpt || excerpts[blockId] || "Block text unavailable" : "Select a block, or use the gutter comment button."}</p>
              <textarea
                value={body}
                onChange={(event) => setBody(event.target.value)}
                placeholder="Leave a comment"
                aria-label="Comment"
                className="mt-2 min-h-20 w-full resize-y rounded-md border border-border bg-background px-2 py-1.5 text-xs leading-relaxed outline-none placeholder:text-muted-foreground/70 focus:border-primary/50"
              />
              <div className="mt-2 flex justify-end">
                <Button size="sm" type="submit" disabled={busy || !blockId || !body.trim()}>
                  Comment
                </Button>
              </div>
            </form>
          ) : null}
        </div>
      </SheetContent>
    </Sheet>
  );
}
