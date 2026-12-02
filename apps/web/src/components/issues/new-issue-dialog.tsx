"use client";

import { createIssueAction, createIssueFromTemplateAction, listIssueTemplatesAction } from "@/lib/actions";
import { applyIssueTemplate } from "@cline/helpers/template";
import { displayIssueKey, WORKFLOW_STATES, type WorkflowState } from "@cline/config/constants";
import type { IssueTemplateRecord } from "@cline/db";
import { Button, Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@cline/ui";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

export function NewIssueDialog({
  open,
  onOpenChange,
  teamId,
  boardId,
  projectId,
  state = "Backlog",
  actorName,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  teamId?: string | null;
  boardId?: string | null;
  projectId?: string | null;
  state?: WorkflowState;
  actorName: string;
}) {
  const router = useRouter();
  const [templates, setTemplates] = useState<IssueTemplateRecord[]>([]);
  const [templateId, setTemplateId] = useState("");
  const [title, setTitle] = useState("");
  const [issueState, setIssueState] = useState<WorkflowState>(state);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const template = templates.find((item) => item.id === templateId) ?? null;
  const preview = template ? applyIssueTemplate(template, { userName: actorName }) : null;

  useEffect(() => {
    if (!open) return;
    setIssueState(state);
    void listIssueTemplatesAction(teamId).then(setTemplates).catch(() => setTemplates([]));
  }, [open, teamId, state]);

  useEffect(() => {
    if (preview) setTitle(preview.title);
  }, [templateId]);

  async function create() {
    setPending(true);
    try {
      const issue = template
        ? await createIssueFromTemplateAction({ templateId: template.id, title: title.trim() || undefined, teamId, boardId, projectId, state: issueState })
        : await createIssueAction({ title, state: issueState, teamId, boardId, projectId });
      onOpenChange(false);
      setTitle("");
      setTemplateId("");
      router.push(`/issues/${displayIssueKey(issue)}`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not create the issue");
    } finally {
      setPending(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>New issue</DialogTitle>
          <DialogDescription>Pick a template or start from a blank title. The issue opens on its own page.</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-3">
          <select value={templateId} onChange={(event) => setTemplateId(event.target.value)} className="h-8 rounded-md border border-border bg-card px-2 text-xs" aria-label="Template">
            <option value="">No template</option>
            {templates.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
                {item.teamKey ? ` · ${item.teamKey}` : ""}
              </option>
            ))}
          </select>
          <input value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Issue title" className="h-8 rounded-md border border-border bg-card px-2 text-sm" />
          <select value={issueState} onChange={(event) => setIssueState(event.target.value as WorkflowState)} className="h-8 rounded-md border border-border bg-card px-2 text-xs" aria-label="Status">
            {WORKFLOW_STATES.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
          {preview?.description ? <p className="max-h-24 overflow-auto whitespace-pre-wrap text-xs text-muted-foreground">{preview.description}</p> : null}
          {error ? <p className="text-xs text-destructive">{error}</p> : null}
          <Button disabled={pending} onClick={() => void create()}>
            {pending ? "Creating…" : "Create issue"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
