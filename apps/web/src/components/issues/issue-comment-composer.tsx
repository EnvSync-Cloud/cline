"use client";

import { useMentionInput } from "@/components/mentions/use-mention-input";
import { usePreferences } from "@/components/providers/preferences-provider";
import { Markdown } from "@/components/kanban/markdown";
import { useMarkdownImageUpload } from "@/lib/use-markdown-image-upload";
import { matchSendKey, sendKeyHint } from "@cline/helpers/keyboard";
import { cn } from "@cline/ui";
import { ArrowUp, Paperclip } from "lucide-react";
import { useEffect, useRef, useState } from "react";

export function IssueCommentComposer({ issueId, onPosted, onAttach }: { issueId: string; onPosted: () => void; onAttach: () => void }) {
  const { preferences } = usePreferences();
  const [draft, setDraft] = useState("");
  const [tab, setTab] = useState<"write" | "preview">("write");
  const [posting, setPosting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const areaRef = useRef<HTMLTextAreaElement>(null);
  const mention = useMentionInput({ areaRef, value: draft, setValue: setDraft });
  const imageUpload = useMarkdownImageUpload({ areaRef, setValue: setDraft, ownerType: "issue", ownerId: issueId });

  useEffect(() => {
    const el = areaRef.current;
    if (!el) return;
    el.style.height = "0px";
    el.style.height = `${Math.max(el.scrollHeight, 24)}px`;
  }, [draft, tab]);

  async function submit() {
    const body = draft.trim();
    if (!body || posting || imageUpload.uploading > 0) return;
    setPosting(true);
    try {
      const response = await fetch(`/api/issues/${issueId}/comments`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ body }),
      });
      const data = (await response.json().catch(() => null)) as { error?: string } | null;
      if (!response.ok) throw new Error(data?.error || "Could not post the comment");
      setDraft("");
      setTab("write");
      setError(null);
      onPosted();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not post the comment");
    } finally {
      setPosting(false);
    }
  }

  return (
    <section className="relative mt-3 rounded-lg border border-white/[0.08] bg-white/[0.03] px-3.5 py-3">
      {tab === "write" ? mention.picker : null}
      {tab === "write" ? (
        <textarea
          ref={areaRef}
          {...mention.handlers}
          value={draft}
          rows={1}
          onChange={(event) => setDraft(event.target.value)}
          {...imageUpload.handlers}
          onKeyDown={(event) => {
            if (mention.onKeyDown(event)) return;
            if (matchSendKey(event, preferences.commentSendKey)) {
              event.preventDefault();
              void submit();
            }
          }}
          placeholder="Leave a comment..."
          className={cn("block w-full resize-none border-0 bg-transparent p-0 text-[13px] leading-6 outline-none placeholder:text-muted-foreground/60", imageUpload.dragging && "rounded-md bg-white/[0.04] ring-1 ring-indigo-400/60")}
        />
      ) : (
        <div className="min-h-6">{draft.trim() ? <Markdown className="text-[13px]">{draft}</Markdown> : <p className="text-[13px] text-muted-foreground">Nothing to preview.</p>}</div>
      )}
      <div className="mt-2 flex items-center justify-end gap-1">
        {draft.trim() ? (
          <button type="button" onClick={() => setTab(tab === "write" ? "preview" : "write")} className="mr-1 rounded-md px-2 py-0.5 text-[12px] text-muted-foreground hover:bg-white/[0.05] hover:text-foreground">
            {tab === "write" ? "Preview" : "Edit"}
          </button>
        ) : null}
        <button type="button" aria-label="Attach a link" title="Attach a link" onClick={onAttach} className="inline-flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground hover:bg-white/[0.06] hover:text-foreground">
          <Paperclip className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          aria-label="Submit comment"
          title={`Comment (${sendKeyHint(preferences.commentSendKey)})`}
          disabled={!draft.trim() || posting || imageUpload.uploading > 0}
          onClick={() => void submit()}
          className={cn("inline-flex h-6 w-6 items-center justify-center rounded-full transition-colors", draft.trim() ? "bg-indigo-500 text-white hover:bg-indigo-400" : "bg-white/[0.08] text-muted-foreground")}
        >
          <ArrowUp className="h-3.5 w-3.5" />
        </button>
      </div>
      {imageUpload.uploading > 0 ? <p className="mt-2 text-xs text-muted-foreground">Uploading image…</p> : null}
      {error || imageUpload.error ? <p className="mt-2 text-xs text-destructive">{error ?? imageUpload.error}</p> : null}
    </section>
  );
}
