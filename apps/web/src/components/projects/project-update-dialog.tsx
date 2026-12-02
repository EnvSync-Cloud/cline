"use client";

import { createProjectUpdateAction } from "@/lib/actions";
import { HEALTH_LABEL, HealthGlyph } from "@/components/linear/glyphs";
import { Dialog, DialogContent, DialogTitle, cn } from "@cline/ui";
import { Pencil } from "lucide-react";
import { useMentionInput } from "@/components/mentions/use-mention-input";
import { useRef, useState } from "react";
import { useProjectRunner } from "./use-project-runner";

const HEALTH_OPTIONS = ["on_track", "at_risk", "off_track"] as const;

/** Compact "Update" button + modal composer for posting a project update (health + markdown body). */
export function ProjectUpdateButton({ projectId, currentHealth, label = "Update" }: { projectId: string; currentHealth: string; label?: string }) {
  const { run, pending } = useProjectRunner();
  const [open, setOpen] = useState(false);
  const [health, setHealth] = useState<string>(currentHealth === "none" ? "on_track" : currentHealth);
  const [body, setBody] = useState("");
  const areaRef = useRef<HTMLTextAreaElement>(null);
  const mention = useMentionInput({ areaRef, value: body, setValue: setBody });

  function submit() {
    if (!body.trim()) return;
    void run(async () => {
      await createProjectUpdateAction({ projectId, health, bodyMd: body.trim() });
      setBody("");
      setOpen(false);
    });
  }

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="inline-flex h-6 items-center gap-1.5 rounded-md px-2 text-[12px] text-muted-foreground transition-colors hover:bg-white/[0.06] hover:text-foreground">
        <Pencil className="h-3 w-3" />
        {label}
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-[560px] gap-0 rounded-xl border border-line-strong bg-surface-overlay p-0 text-[13px]">
          <DialogTitle className="sr-only">New project update</DialogTitle>
          <div className="flex items-center gap-1.5 px-4 pt-4">
            {HEALTH_OPTIONS.map((option) => (
              <button
                key={option}
                type="button"
                onClick={() => setHealth(option)}
                className={cn("inline-flex h-7 items-center gap-1.5 rounded-full border px-2.5 text-[12px] transition-colors", health === option ? "border-line-strong bg-white/[0.07] text-foreground" : "border-line-strong text-muted-foreground hover:bg-white/[0.04] hover:text-foreground")}
              >
                <HealthGlyph health={option} size={13} />
                {HEALTH_LABEL[option]}
              </button>
            ))}
          </div>
          <div className="relative">
          {mention.picker}
          <textarea
            ref={areaRef}
            autoFocus
            {...mention.handlers}
            value={body}
            onChange={(event) => setBody(event.target.value)}
            onKeyDown={(event) => {
              if (mention.onKeyDown(event)) return;
              if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) submit();
            }}
            rows={6}
            placeholder="Write a project update..."
            className="min-h-[140px] w-full resize-none bg-transparent px-4 py-3 text-[13px] leading-relaxed outline-none placeholder:text-muted-foreground/60"
          />
          </div>
          <div className="flex items-center justify-end gap-2 border-t border-line px-4 py-3">
            <button type="button" onClick={() => setOpen(false)} className="h-7 rounded-md px-2.5 text-[13px] text-muted-foreground hover:bg-white/[0.06] hover:text-foreground">
              Cancel
            </button>
            <button type="button" disabled={pending || !body.trim()} onClick={submit} className="h-7 rounded-md bg-[#5e6ad2] px-3 text-[13px] font-medium text-white transition-colors hover:bg-[#6c78e0] disabled:opacity-50">
              Post update
            </button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
