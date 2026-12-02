"use client";

import { usePreferences } from "@/components/providers/preferences-provider";
import { updateIssueAction } from "@/lib/actions";
import { useMarkdownImageUpload } from "@/lib/use-markdown-image-upload";
import { matchSendKey } from "@cline/helpers/keyboard";
import type { BoardIssue } from "@cline/db";
import { cn } from "@cline/ui";
import { useEffect, useRef, useState } from "react";
import { Markdown } from "./markdown";

export function IssueDescription({ issue, onChange }: { issue: BoardIssue; onChange: (issue: BoardIssue) => void }) {
  const description = issue.description ?? "";
  const [value, setValue] = useState(description);
  const [mode, setMode] = useState<"write" | "preview">(description.trim() ? "preview" : "write");
  const [status, setStatus] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const { preferences } = usePreferences();
  const savedRef = useRef(description);
  const valueRef = useRef(value);
  const areaRef = useRef<HTMLTextAreaElement>(null);
  valueRef.current = value;
  const imageUpload = useMarkdownImageUpload({ areaRef, setValue, ownerType: "issue", ownerId: issue.id, onSettled: () => void save() });

  useEffect(() => {
    const nextDescription = issue.description ?? "";
    savedRef.current = nextDescription;
    setValue(nextDescription);
    setMode(nextDescription.trim() ? "preview" : "write");
    setStatus("idle");
    // Reset only when switching issues; edits are tracked locally.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [issue.id]);

  async function save() {
    const next = valueRef.current;
    if (next === savedRef.current) return;
    setStatus("saving");
    try {
      const saved = await updateIssueAction({ id: issue.id, description: next });
      savedRef.current = next;
      setStatus("saved");
      if (saved) onChange(saved);
    } catch {
      setStatus("error");
    }
  }

  return (
    <section className="flex flex-col gap-2">
      <div className="flex items-center justify-between">
        <h3 className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Description</h3>
        <div className="flex items-center gap-2">
          <span className="text-[11px] text-muted-foreground">
            {imageUpload.uploading > 0 ? "Uploading image…" : imageUpload.error ? imageUpload.error : status === "saving" ? "Saving…" : status === "saved" ? "Saved" : status === "error" ? "Could not save" : ""}
          </span>
          <div className="inline-flex rounded-md border border-border p-0.5 text-xs">
            {(["write", "preview"] as const).map((item) => (
              <button
                key={item}
                type="button"
                onClick={() => {
                  if (item === "preview") void save();
                  setMode(item);
                }}
                className={cn(
                  "rounded px-2 py-0.5 capitalize transition-colors",
                  mode === item ? "bg-accent text-foreground" : "text-muted-foreground hover:text-foreground",
                )}
              >
                {item}
              </button>
            ))}
          </div>
        </div>
      </div>
      {mode === "write" ? (
        <textarea
          ref={areaRef}
          value={value}
          onChange={(event) => {
            setValue(event.target.value);
            if (status !== "idle") setStatus("idle");
          }}
          {...imageUpload.handlers}
          onBlur={() => void save()}
          onKeyDown={(event) => {
            if (matchSendKey(event, preferences.commentSendKey)) {
              event.preventDefault();
              void save().then(() => setMode("preview"));
            }
          }}
          placeholder="Add a description… Markdown supported (# headings, - lists, `code`, [links](https://…))"
          className={cn("min-h-40 w-full resize-y rounded-md border border-border bg-transparent p-3 font-mono text-xs leading-relaxed outline-none placeholder:text-muted-foreground focus:border-ring", imageUpload.dragging && "border-ring")}
        />
      ) : (
        <div
          className="min-h-16 cursor-text rounded-md border border-transparent p-1 hover:border-border"
          onDoubleClick={() => setMode("write")}
          title="Double-click to edit"
        >
          {value.trim() ? <Markdown>{value}</Markdown> : <p className="text-xs text-muted-foreground">No description. Switch to Write to add one.</p>}
        </div>
      )}
    </section>
  );
}
