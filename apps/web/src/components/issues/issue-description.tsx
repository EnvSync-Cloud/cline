"use client";

import { Markdown } from "@/components/kanban/markdown";
import { usePreferences } from "@/components/providers/preferences-provider";
import { updateIssueAction } from "@/lib/actions";
import { useMarkdownImageUpload } from "@/lib/use-markdown-image-upload";
import { matchSendKey } from "@cline/helpers/keyboard";
import type { BoardIssue } from "@cline/db";
import { cn } from "@cline/ui";
import { useEffect, useRef, useState } from "react";

const PROSE = [
  "text-[14px] leading-[1.7] text-foreground/90",
  "[&_h1]:mb-2 [&_h1]:mt-5 [&_h1]:text-[20px] [&_h1]:font-semibold",
  "[&_h2]:mb-2 [&_h2]:mt-5 [&_h2]:text-[17px] [&_h2]:font-semibold [&_h2]:tracking-tight",
  "[&_h3]:mb-1.5 [&_h3]:mt-4 [&_h3]:text-[15px] [&_h3]:font-semibold",
  "[&_p]:my-2",
  "[&_ul]:my-2 [&_ul]:space-y-1 [&_ol]:my-2 [&_ol]:space-y-1",
  "[&_li:has(input)]:list-none [&_ul:has(input)]:pl-1",
  "[&_input[type=checkbox]]:mr-2 [&_input[type=checkbox]]:h-3.5 [&_input[type=checkbox]]:w-3.5 [&_input[type=checkbox]]:-translate-y-px [&_input[type=checkbox]]:accent-indigo-500",
  "[&_pre]:my-3 [&_pre]:rounded-lg [&_pre]:border-white/[0.06] [&_pre]:bg-black/40 [&_pre]:p-3.5",
  "[&_:not(pre)>code]:rounded-md [&_:not(pre)>code]:bg-white/[0.07] [&_:not(pre)>code]:px-1.5 [&_:not(pre)>code]:py-0.5",
].join(" ");

export function IssueDescription({ issue, onChange }: { issue: BoardIssue; onChange: (issue: BoardIssue) => void }) {
  const description = issue.description ?? "";
  const [value, setValue] = useState(description);
  const [editing, setEditing] = useState(false);
  const [mode, setMode] = useState<"write" | "preview">("write");
  const [status, setStatus] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const { preferences } = usePreferences();
  const savedRef = useRef(description);
  const valueRef = useRef(value);
  const areaRef = useRef<HTMLTextAreaElement>(null);
  valueRef.current = value;
  const imageUpload = useMarkdownImageUpload({ areaRef, setValue, ownerType: "issue", ownerId: issue.id, onSettled: () => void save() });

  useEffect(() => {
    const next = issue.description ?? "";
    savedRef.current = next;
    setValue(next);
    setEditing(false);
    setMode("write");
    setStatus("idle");
    // Reset only when switching issues; edits are tracked locally.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [issue.id]);

  useEffect(() => {
    const el = areaRef.current;
    if (!el || !editing || mode !== "write") return;
    el.style.height = "0px";
    el.style.height = `${Math.max(el.scrollHeight, 72)}px`;
  }, [value, editing, mode]);

  useEffect(() => {
    if (editing && mode === "write") {
      const el = areaRef.current;
      if (el && document.activeElement !== el) {
        el.focus();
        el.setSelectionRange(el.value.length, el.value.length);
      }
    }
  }, [editing, mode]);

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

  async function finish() {
    await save();
    setEditing(false);
    setMode("write");
  }

  if (!editing) {
    return value.trim() ? (
      <div
        className="cursor-text"
        onClick={(event) => {
          if ((event.target as HTMLElement).closest("a, button, input")) return;
          if (window.getSelection()?.toString()) return;
          setEditing(true);
        }}
      >
        <Markdown className={cn(PROSE)}>{value}</Markdown>
      </div>
    ) : (
      <button type="button" onClick={() => setEditing(true)} className="block w-full cursor-text text-left text-[14px] leading-[1.7] text-muted-foreground/60">
        Add description...
      </button>
    );
  }

  return (
    <div
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) void finish();
      }}
    >
      {mode === "write" ? (
        <textarea
          ref={areaRef}
          value={value}
          onChange={(event) => {
            setValue(event.target.value);
            if (status !== "idle") setStatus("idle");
          }}
          onKeyDown={(event) => {
            if (matchSendKey(event, preferences.commentSendKey) || event.key === "Escape") {
              event.preventDefault();
              void finish();
            }
          }}
          {...imageUpload.handlers}
          placeholder="Add description..."
          className={cn("block min-h-[72px] w-full resize-none border-0 bg-transparent p-0 text-[14px] leading-[1.7] text-foreground/90 outline-none placeholder:text-muted-foreground/60", imageUpload.dragging && "rounded-md bg-white/[0.04] ring-1 ring-indigo-400/60")}
        />
      ) : (
        <div className="min-h-[72px]">{value.trim() ? <Markdown className={PROSE}>{value}</Markdown> : <p className="text-[13px] text-muted-foreground">Nothing to preview.</p>}</div>
      )}
      <div className="mt-2 flex items-center gap-1 text-[12px]">
        {(["write", "preview"] as const).map((item) => (
          <button
            key={item}
            type="button"
            onClick={() => setMode(item)}
            className={cn("rounded-md px-2 py-0.5 capitalize transition-colors", mode === item ? "bg-white/[0.08] text-foreground" : "text-muted-foreground hover:text-foreground")}
          >
            {item}
          </button>
        ))}
        <span className="ml-2 text-[11px] text-muted-foreground">{imageUpload.uploading > 0 ? "Uploading image…" : imageUpload.error ? imageUpload.error : status === "saving" ? "Saving…" : status === "saved" ? "Saved" : status === "error" ? "Could not save" : ""}</span>
        <button type="button" onClick={() => void finish()} className="ml-auto rounded-md bg-white/[0.08] px-2.5 py-0.5 text-foreground transition-colors hover:bg-white/[0.12]">
          Save
        </button>
      </div>
    </div>
  );
}
