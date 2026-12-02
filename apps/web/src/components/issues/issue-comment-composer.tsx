"use client";

import { usePreferences } from "@/components/providers/preferences-provider";
import { Markdown } from "@/components/kanban/markdown";
import { matchSendKey, sendKeyHint } from "@cline/helpers/keyboard";
import { Button } from "@cline/ui";
import { useState } from "react";

export function IssueCommentComposer({ issueId, onPosted }: { issueId: string; onPosted: () => void }) {
  const { preferences } = usePreferences();
  const [draft, setDraft] = useState("");
  const [tab, setTab] = useState<"write" | "preview">("write");
  const [posting, setPosting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    const body = draft.trim();
    if (!body || posting) return;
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
    <section className="mt-4 rounded-md border border-border">
      <div className="flex gap-1 border-b border-border px-2 py-1">
        {(["write", "preview"] as const).map((item) => (
          <button key={item} type="button" className={`rounded px-2 py-0.5 text-xs capitalize ${tab === item ? "bg-accent" : "text-muted-foreground"}`} onClick={() => setTab(item)}>
            {item}
          </button>
        ))}
      </div>
      {tab === "write" ? (
        <textarea
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (matchSendKey(event, preferences.commentSendKey)) {
              event.preventDefault();
              void submit();
            }
          }}
          placeholder="Leave a comment…"
          rows={3}
          className="block w-full resize-y bg-transparent p-2.5 text-sm outline-none"
        />
      ) : (
        <div className="min-h-[4.5rem] p-2.5">{draft.trim() ? <Markdown>{draft}</Markdown> : <p className="text-xs text-muted-foreground">Nothing to preview.</p>}</div>
      )}
      <div className="flex items-center justify-between px-2 pb-2">
        <span className="text-[11px] text-muted-foreground">{sendKeyHint(preferences.commentSendKey)}</span>
        <Button type="button" size="sm" disabled={!draft.trim() || posting} onClick={() => void submit()}>
          {posting ? "Posting…" : "Comment"}
        </Button>
      </div>
      {error ? <p className="px-2 pb-2 text-xs text-destructive">{error}</p> : null}
    </section>
  );
}
