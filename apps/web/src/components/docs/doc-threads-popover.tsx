"use client";

import { MentionText } from "@/components/mentions/mention-text";
import { Button, Popover, PopoverContent, PopoverTrigger } from "@cline/ui";
import { MessageSquare } from "lucide-react";
import { useState } from "react";
import { useDisplayName } from "@/components/providers/preferences-provider";
import { MiniAvatar } from "./doc-avatar";
import { relativeTime, type Thread } from "./doc-comment-threads";

export function DocThreadsPopover({ threads, total, onJump }: { threads: Thread[]; total: number; onJump: (blockId: string) => void }) {
  const nameOf = useDisplayName();
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<"open" | "resolved">("open");
  const openThreads = threads.filter((thread) => !thread.resolved);
  const resolvedThreads = threads.filter((thread) => thread.resolved);
  const shown = tab === "open" ? openThreads : resolvedThreads;
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button size="sm" variant="outline" aria-label="Comments">
          <MessageSquare className="h-3.5 w-3.5" />
          Comments
          <span className="text-muted-foreground">{total}</span>
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[320px] border-white/[0.08] bg-surface-raised p-0 shadow-[0_10px_32px_rgba(0,0,0,0.5)]" onOpenAutoFocus={(event) => event.preventDefault()}>
        <div className="flex items-center gap-1 border-b border-white/[0.06] p-2">
          {(["open", "resolved"] as const).map((value) => (
            <button
              key={value}
              type="button"
              onClick={() => setTab(value)}
              className={`rounded-md px-2.5 py-1 text-[12px] capitalize transition-colors ${tab === value ? "bg-white/[0.08] text-foreground" : "text-muted-foreground hover:text-foreground"}`}
            >
              {value}
              <span className="ml-1.5 text-muted-foreground">{value === "open" ? openThreads.length : resolvedThreads.length}</span>
            </button>
          ))}
        </div>
        <ul className="max-h-[360px] overflow-y-auto p-1">
          {shown.length === 0 ? <li className="px-3 py-6 text-center text-[12px] text-muted-foreground">{tab === "open" ? "No open threads" : "No resolved threads"}</li> : null}
          {shown.map((thread) => {
            const first = thread.comments[0];
            if (!first) return null;
            const author = nameOf({ name: first.authorName, email: first.authorEmail });
            return (
              <li key={thread.blockId}>
                <button
                  type="button"
                  className="flex w-full items-start gap-2 rounded-md px-2 py-2 text-left transition-colors hover:bg-white/[0.06]"
                  onClick={() => {
                    setOpen(false);
                    onJump(thread.blockId);
                  }}
                >
                  <MiniAvatar name={author} seed={first.authorId ?? author} size={20} />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2 text-[12px]">
                      <span className="truncate font-medium text-foreground">{author}</span>
                      <span className="shrink-0 text-[11px] text-muted-foreground">{relativeTime(first.createdAt)}</span>
                      {thread.comments.length > 1 ? <span className="ml-auto shrink-0 text-[11px] text-muted-foreground">{thread.comments.length}</span> : null}
                    </span>
                    {thread.excerpt ? <span className="mt-0.5 block truncate border-l-2 border-amber-400/40 pl-1.5 text-[11px] text-muted-foreground">{thread.excerpt}</span> : null}
                    <MentionText text={first.body} className="mt-0.5 line-clamp-2 block text-[12px] leading-4 text-foreground/80" />
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </PopoverContent>
    </Popover>
  );
}
