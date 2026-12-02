"use client";

import { updateIssueAction } from "@/lib/actions";
import type { BoardIssue } from "@cline/db";
import { useEffect, useRef, useState } from "react";

export function IssueTitle({ issue, onChange }: { issue: BoardIssue; onChange: (issue: BoardIssue) => void }) {
  const [title, setTitle] = useState(issue.title);
  const [error, setError] = useState<string | null>(null);
  const ref = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    setTitle(issue.title);
  }, [issue.title]);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "0px";
    el.style.height = `${el.scrollHeight}px`;
  }, [title]);

  async function saveTitle() {
    const next = title.trim() || "Untitled";
    if (next === issue.title) {
      setTitle(next);
      return;
    }
    try {
      const saved = await updateIssueAction({ id: issue.id, title: next });
      if (saved) onChange(saved);
      setError(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not rename the issue");
    }
  }

  return (
    <div>
      <textarea
        ref={ref}
        rows={1}
        value={title}
        onChange={(event) => setTitle(event.target.value.replace(/\n/g, " "))}
        onBlur={() => void saveTitle()}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            (event.target as HTMLTextAreaElement).blur();
          }
        }}
        aria-label="Title"
        placeholder="Issue title"
        className="block w-full resize-none overflow-hidden border-0 bg-transparent p-0 text-[22px] font-semibold leading-snug tracking-tight text-foreground outline-none placeholder:text-muted-foreground/50"
      />
      {error ? <p className="mt-1 text-xs text-destructive">{error}</p> : null}
    </div>
  );
}
