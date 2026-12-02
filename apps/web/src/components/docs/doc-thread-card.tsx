"use client";

import { ArrowUp, Check, RotateCcw, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { MentionText } from "@/components/mentions/mention-text";
import { useMentionInput } from "@/components/mentions/use-mention-input";
import { useDisplayName } from "@/components/providers/preferences-provider";
import { MiniAvatar } from "./doc-avatar";
import { relativeTime, type Thread } from "./doc-comment-threads";

const CARD = "w-[280px] rounded-xl border bg-surface-raised shadow-[0_10px_32px_rgba(0,0,0,0.5)]";

export function InlineComposer({
  placeholder,
  autoFocus = false,
  onSubmit,
  onCancel,
}: {
  placeholder: string;
  autoFocus?: boolean;
  onSubmit: (body: string) => Promise<void>;
  onCancel?: () => void;
}) {
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const area = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (autoFocus) area.current?.focus({ preventScroll: true });
  }, [autoFocus]);
  const mention = useMentionInput({ areaRef: area, value: body, setValue: setBody });
  const ready = body.trim().length > 0 && !busy;
  const send = () => {
    if (!ready) return;
    setBusy(true);
    void onSubmit(body.trim())
      .then(() => setBody(""))
      .finally(() => setBusy(false));
  };
  return (
    <div className="relative">
    {mention.picker}
    <div className="flex items-end gap-1.5 rounded-lg border border-white/[0.07] bg-white/[0.04] py-1.5 pl-2.5 pr-1.5 focus-within:border-white/[0.16]">
      <textarea
        ref={area}
        {...mention.handlers}
        rows={1}
        value={body}
        placeholder={placeholder}
        aria-label={placeholder}
        onChange={(event) => {
          setBody(event.target.value);
          event.target.style.height = "auto";
          event.target.style.height = `${Math.min(event.target.scrollHeight, 120)}px`;
        }}
        onKeyDown={(event) => {
          if (mention.onKeyDown(event)) return;
          if (event.key === "Enter" && !event.shiftKey) {
            event.preventDefault();
            send();
          } else if (event.key === "Escape") {
            event.stopPropagation();
            onCancel?.();
          }
        }}
        className="max-h-[120px] min-h-[20px] flex-1 resize-none bg-transparent text-[13px] leading-5 text-foreground outline-none placeholder:text-muted-foreground/70"
      />
      <button
        type="button"
        aria-label="Send"
        disabled={!ready}
        onClick={send}
        className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full transition-colors ${ready ? "bg-indigo-500 text-white hover:bg-indigo-400" : "bg-white/[0.06] text-muted-foreground/60"}`}
      >
        <ArrowUp className="h-3 w-3" strokeWidth={2.5} />
      </button>
    </div>
    </div>
  );
}

export function NewCommentCard({ onSubmit, onCancel }: { onSubmit: (body: string) => Promise<void>; onCancel: () => void }) {
  return (
    <div className={`${CARD} border-indigo-400/30 p-2`}>
      <InlineComposer placeholder="Add a comment…" autoFocus onSubmit={onSubmit} onCancel={onCancel} />
    </div>
  );
}

export function ThreadCard({
  thread,
  canComment,
  autoFocus,
  showPreview,
  onResolve,
  onReply,
  onClose,
}: {
  thread: Thread;
  canComment: boolean;
  autoFocus: boolean;
  /** Only when the commented text is not on the page anymore. */
  showPreview: boolean;
  onResolve: (resolved: boolean) => Promise<void>;
  onReply: (body: string) => Promise<void>;
  onClose: () => void;
}) {
  const nameOf = useDisplayName();
  const [busy, setBusy] = useState(false);
  return (
    <div className={`${CARD} ${thread.resolved ? "border-white/[0.08]" : "border-amber-400/25"}`}>
      {showPreview && thread.excerpt ? <p className="mx-3 mt-2.5 truncate border-l-2 border-amber-400/40 pl-2 text-[11px] text-muted-foreground">{thread.excerpt}</p> : null}
      <ul className="flex flex-col gap-3 px-3 pb-2 pt-2.5">
        {thread.comments.map((comment, index) => {
          const author = nameOf({ name: comment.authorName, email: comment.authorEmail });
          return (
            <li key={comment.id} className="group/comment">
              <div className="flex items-center gap-2">
                <MiniAvatar name={author} seed={comment.authorId ?? author} size={20} />
                <span className="min-w-0 truncate text-[12px] font-medium text-foreground">{author}</span>
                <span className="shrink-0 text-[11px] text-muted-foreground">{relativeTime(comment.createdAt)}</span>
                {index === 0 ? (
                  <span className="ml-auto flex shrink-0 items-center gap-0.5">
                    {canComment ? (
                      <button
                        type="button"
                        title={thread.resolved ? "Reopen thread" : "Resolve thread"}
                        aria-label={thread.resolved ? "Reopen thread" : "Resolve thread"}
                        disabled={busy}
                        onClick={() => {
                          setBusy(true);
                          void onResolve(!thread.resolved).finally(() => setBusy(false));
                        }}
                        className={`flex h-6 w-6 items-center justify-center rounded-md transition-colors hover:bg-white/[0.08] ${thread.resolved ? "text-emerald-400" : "text-muted-foreground hover:text-foreground"}`}
                      >
                        {thread.resolved ? <RotateCcw className="h-3.5 w-3.5" /> : <Check className="h-3.5 w-3.5" />}
                      </button>
                    ) : null}
                    <button type="button" title="Close" aria-label="Close thread" onClick={onClose} className="flex h-6 w-6 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-white/[0.08] hover:text-foreground">
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </span>
                ) : null}
              </div>
              <MentionText text={comment.body} className="mt-1 block whitespace-pre-wrap pl-7 text-[13px] leading-5 text-foreground/90" />
            </li>
          );
        })}
      </ul>
      {thread.resolved ? <p className="px-3 pb-2.5 text-[11px] text-emerald-400/80">Resolved</p> : null}
      {canComment ? (
        <div className="px-2 pb-2">
          <InlineComposer placeholder="Reply…" autoFocus={autoFocus} onSubmit={onReply} />
        </div>
      ) : null}
    </div>
  );
}
