"use client";

import { useDisplayName, usePreferences } from "@/components/providers/preferences-provider";
import { useMentionInput } from "@/components/mentions/use-mention-input";
import { useMarkdownImageUpload } from "@/lib/use-markdown-image-upload";
import { matchSendKey, sendKeyHint } from "@cline/helpers/keyboard";
import { Avatar, AvatarFallback, Button } from "@cline/ui";
import type { IssueCommentRecord } from "@cline/db";
import { Trash2 } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Markdown } from "./markdown";

type Viewer = { id: string; role: "admin" | "member" };

function relativeTime(iso: string, now = Date.now()): string {
  const seconds = Math.max(0, Math.round((now - new Date(iso).getTime()) / 1000));
  if (seconds < 45) return "just now";
  if (seconds < 3600) return `${Math.max(1, Math.round(seconds / 60))}m ago`;
  if (seconds < 86400) return `${Math.round(seconds / 3600)}h ago`;
  if (seconds < 604800) return `${Math.round(seconds / 86400)}d ago`;
  return new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

function initials(name: string | null, email: string | null): string {
  const source = (name || email || "?").trim();
  const parts = source.split(/[\s@._-]+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "?") + (parts.length > 1 ? (parts[1]?.[0] ?? "") : "")).toUpperCase();
}

export function IssueComments({ issueId }: { issueId: string }) {
  const [comments, setComments] = useState<IssueCommentRecord[]>([]);
  const [viewer, setViewer] = useState<Viewer | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [tab, setTab] = useState<"write" | "preview">("write");
  const [posting, setPosting] = useState(false);
  const areaRef = useRef<HTMLTextAreaElement>(null);
  const mention = useMentionInput({ areaRef, value: draft, setValue: setDraft });
  const imageUpload = useMarkdownImageUpload({ areaRef, setValue: setDraft, ownerType: "issue", ownerId: issueId });
  const nameOf = useDisplayName();
  const { preferences } = usePreferences();

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch(`/api/issues/${issueId}/comments`, { cache: "no-store" });
      if (!response.ok) throw new Error("Could not load comments");
      const data = (await response.json()) as { comments: IssueCommentRecord[]; viewer: Viewer };
      setComments(data.comments);
      setViewer(data.viewer);
      setError(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load comments");
    } finally {
      setLoading(false);
    }
  }, [issueId]);

  useEffect(() => {
    setComments([]);
    setDraft("");
    setTab("write");
    void load();
  }, [load]);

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
      const data = (await response.json().catch(() => null)) as { comment?: IssueCommentRecord; error?: string } | null;
      if (!response.ok || !data?.comment) throw new Error(data?.error || "Could not post the comment");
      setComments((current) => [...current, data.comment!]);
      setDraft("");
      setTab("write");
      setError(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not post the comment");
    } finally {
      setPosting(false);
    }
  }

  async function remove(comment: IssueCommentRecord) {
    const previous = comments;
    setComments((current) => current.filter((item) => item.id !== comment.id));
    const response = await fetch(`/api/issues/${issueId}/comments/${comment.id}`, { method: "DELETE" });
    if (!response.ok) {
      setComments(previous);
      setError("Could not delete the comment");
    }
  }

  return (
    <section className="flex flex-col gap-3 border-t border-border pt-4">
      <h3 className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
        Comments{comments.length > 0 ? ` · ${comments.length}` : ""}
      </h3>
      {loading && comments.length === 0 ? <p className="text-xs text-muted-foreground">Loading comments…</p> : null}
      {!loading && comments.length === 0 && !error ? <p className="text-xs text-muted-foreground">No comments yet.</p> : null}
      <ul className="flex flex-col gap-3">
        {comments.map((comment) => {
          const author = nameOf({ name: comment.authorName, email: comment.authorEmail });
          const canDelete = Boolean(viewer && (viewer.role === "admin" || viewer.id === comment.authorId));
          return (
            <li key={comment.id} className="group flex gap-2.5">
              <Avatar className="mt-0.5 h-6 w-6 shrink-0">
                <AvatarFallback className="text-[10px]">{initials(comment.authorName, comment.authorEmail)}</AvatarFallback>
              </Avatar>
              <div className="min-w-0 flex-1 rounded-md border border-border bg-card/40 px-3 py-2">
                <div className="flex items-center gap-2 text-xs">
                  <span className="font-medium">{author}</span>
                  <time className="text-muted-foreground" dateTime={comment.createdAt} title={new Date(comment.createdAt).toLocaleString()}>
                    {relativeTime(comment.createdAt)}
                  </time>
                  {canDelete ? (
                    <button
                      type="button"
                      aria-label="Delete comment"
                      onClick={() => void remove(comment)}
                      className="ml-auto rounded p-1 text-muted-foreground opacity-0 transition-opacity hover:bg-accent hover:text-foreground focus:opacity-100 group-hover:opacity-100"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  ) : null}
                </div>
                <Markdown className="mt-1">{comment.body}</Markdown>
              </div>
            </li>
          );
        })}
      </ul>
      {error ? <p className="text-xs text-red-400">{error}</p> : null}
      <div className="relative rounded-md border border-border focus-within:border-ring">
        <div className="flex items-center gap-1 border-b border-border px-2 py-1 text-xs">
          {(["write", "preview"] as const).map((item) => (
            <button
              key={item}
              type="button"
              onClick={() => setTab(item)}
              className={`rounded px-2 py-0.5 capitalize ${tab === item ? "bg-accent text-foreground" : "text-muted-foreground hover:text-foreground"}`}
            >
              {item}
            </button>
          ))}
        </div>
        {tab === "write" ? mention.picker : null}
        {tab === "write" ? (
          <textarea
            ref={areaRef}
            {...mention.handlers}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            {...imageUpload.handlers}
            onKeyDown={(event) => {
              if (mention.onKeyDown(event)) return;
              if (matchSendKey(event, preferences.commentSendKey)) {
                event.preventDefault();
                void submit();
              }
            }}
            placeholder="Leave a comment… (Markdown supported)"
            rows={3}
            className={`block w-full resize-y bg-transparent p-2.5 text-sm outline-none placeholder:text-muted-foreground ${imageUpload.dragging ? "bg-accent/40" : ""}`}
          />
        ) : (
          <div className="min-h-[4.5rem] p-2.5">
            {draft.trim() ? <Markdown>{draft}</Markdown> : <p className="text-xs text-muted-foreground">Nothing to preview.</p>}
          </div>
        )}
        <div className="flex items-center justify-between px-2 pb-2">
          <span className="text-[11px] text-muted-foreground">{imageUpload.uploading > 0 ? "Uploading image…" : imageUpload.error ? imageUpload.error : sendKeyHint(preferences.commentSendKey)}</span>
          <Button type="button" size="sm" disabled={!draft.trim() || posting || imageUpload.uploading > 0} onClick={() => void submit()}>
            {posting ? "Posting…" : "Comment"}
          </Button>
        </div>
      </div>
    </section>
  );
}
