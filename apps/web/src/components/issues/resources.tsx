"use client";

import { addIssueResourceAction, removeIssueResourceAction } from "@/lib/actions";
import type { ResourceKind } from "@cline/config/constants";
import type { IssueResourceRecord } from "@cline/db";
import { ExternalLink, GitBranch, GitPullRequest, Link2, Paperclip, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";

export function ResourceIcon({ kind, className }: { kind: string; className?: string }) {
  if (kind === "pr") return <GitPullRequest className={className} />;
  if (kind === "branch") return <GitBranch className={className} />;
  if (kind === "attachment") return <Paperclip className={className} />;
  return <Link2 className={className} />;
}

export function Resources({
  issueId,
  resources,
  open,
  onOpenChange,
  onRefresh,
}: {
  issueId: string;
  resources: IssueResourceRecord[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onRefresh: () => void;
}) {
  const [kind, setKind] = useState<ResourceKind>("link");
  const [title, setTitle] = useState("");
  const [url, setUrl] = useState("");
  const [error, setError] = useState<string | null>(null);
  const urlRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) urlRef.current?.focus();
  }, [open]);

  if (!open && resources.length === 0) return null;

  return (
    <section className="mt-4">
      {resources.length > 0 ? (
        <>
          <div className="py-1 text-[13px] font-medium text-foreground">Resources</div>
          <ul className="flex flex-col">
            {resources.map((resource) => (
              <li key={resource.id} className="group -mx-2 flex items-center gap-2.5 rounded-md px-2 py-1.5 text-[13px] hover:bg-white/[0.04]">
                <ResourceIcon kind={resource.kind} className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                {resource.removed ? (
                  <span className="min-w-0 flex-1 truncate text-muted-foreground">File removed</span>
                ) : resource.url ? (
                  <a href={resource.url} target="_blank" rel="noreferrer" className="flex min-w-0 flex-1 items-center gap-1.5">
                    <span className="truncate">{resource.title || resource.url}</span>
                    <ExternalLink className="h-3 w-3 shrink-0 text-muted-foreground opacity-0 group-hover:opacity-100" />
                  </a>
                ) : (
                  <span className="min-w-0 flex-1 truncate">{resource.title}</span>
                )}
                <button
                  type="button"
                  aria-label="Remove resource"
                  className="rounded p-0.5 text-muted-foreground opacity-0 transition-opacity hover:text-foreground group-hover:opacity-100"
                  onClick={() =>
                    void removeIssueResourceAction(issueId, resource.id)
                      .then(() => onRefresh())
                      .catch((cause: unknown) => setError(cause instanceof Error ? cause.message : "Could not remove the resource"))
                  }
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </li>
            ))}
          </ul>
        </>
      ) : null}
      {open ? (
        <form
          id="issue-composer-resources"
          className="mt-1 flex items-center gap-1.5 rounded-lg border border-white/[0.08] bg-white/[0.03] px-2 py-1.5"
          onKeyDown={(event) => {
            if (event.key === "Escape") onOpenChange(false);
          }}
          onSubmit={(event) => {
            event.preventDefault();
            if (!url.trim() && !title.trim()) return;
            void addIssueResourceAction({ issueId, kind, title, url: url || null })
              .then(() => {
                setTitle("");
                setUrl("");
                setError(null);
                onRefresh();
                onOpenChange(false);
              })
              .catch((cause: unknown) => setError(cause instanceof Error ? cause.message : "Could not add the resource"));
          }}
        >
          <select value={kind} onChange={(event) => setKind(event.target.value as ResourceKind)} className="h-7 rounded-md bg-white/[0.05] px-1.5 text-[12px] outline-none" aria-label="Resource kind">
            <option value="link">Link</option>
            <option value="pr">Pull request</option>
            <option value="branch">Branch</option>
            <option value="attachment">Attachment</option>
          </select>
          <input ref={urlRef} value={url} onChange={(event) => setUrl(event.target.value)} placeholder="Paste a URL" className="h-7 min-w-0 flex-1 bg-transparent px-1 text-[13px] outline-none placeholder:text-muted-foreground/60" />
          <input value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Title (optional)" className="h-7 w-36 bg-transparent px-1 text-[13px] outline-none placeholder:text-muted-foreground/60" />
          <button type="submit" className="h-7 rounded-md bg-white/[0.08] px-2.5 text-[12px] hover:bg-white/[0.12]">
            Add
          </button>
          <button type="button" aria-label="Close" onClick={() => onOpenChange(false)} className="rounded p-0.5 text-muted-foreground hover:text-foreground">
            <X className="h-3.5 w-3.5" />
          </button>
        </form>
      ) : null}
      {error ? <p className="mt-2 text-xs text-destructive">{error}</p> : null}
    </section>
  );
}
