"use client";

import { startIssueTimerAction, stopIssueTimerAction } from "@/lib/actions";
import { formatDuration } from "@cline/helpers/time";
import type { IssueResourceRecord, IssueTimeEntryRecord } from "@cline/db";
import { Plus, Timer } from "lucide-react";
import { useState } from "react";
import { ResourceIcon } from "./resources";

export function RailTimeResources({
  issueId,
  entries,
  rollupSeconds,
  resources,
  onLogTime,
  onAddResource,
  onRefresh,
}: {
  issueId: string;
  entries: IssueTimeEntryRecord[];
  rollupSeconds: number;
  resources: IssueResourceRecord[];
  onLogTime: () => void;
  onAddResource: () => void;
  onRefresh: () => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const running = entries.find((entry) => entry.running);

  return (
    <section>
      <h2 className="mb-1 text-[11px] font-medium text-muted-foreground">Time & resources</h2>
      <div className="-mx-1.5 flex items-center gap-2 rounded-md px-1.5 py-1 text-[13px]">
        <Timer className={`h-3.5 w-3.5 shrink-0 ${running ? "text-amber-300" : "text-muted-foreground"}`} />
        <span className="flex-1 truncate">{formatDuration(rollupSeconds)}</span>
        <button
          type="button"
          className="rounded px-1.5 py-0.5 text-[12px] text-muted-foreground hover:bg-white/[0.06] hover:text-foreground"
          onClick={() =>
            void (running ? stopIssueTimerAction(issueId) : startIssueTimerAction(issueId))
              .then(() => onRefresh())
              .catch((cause: unknown) => setError(cause instanceof Error ? cause.message : "Could not change the timer"))
          }
        >
          {running ? "Stop" : "Start"}
        </button>
        <button type="button" className="rounded px-1.5 py-0.5 text-[12px] text-muted-foreground hover:bg-white/[0.06] hover:text-foreground" onClick={onLogTime}>
          + Log
        </button>
      </div>
      <ul className="-mx-1.5 flex flex-col">
        {resources.slice(0, 4).map((resource) => (
          <li key={resource.id}>
            <a href={resource.url ?? undefined} target="_blank" rel="noreferrer" className="flex items-center gap-2 rounded-md px-1.5 py-1 text-[13px] hover:bg-white/[0.04]">
              <ResourceIcon kind={resource.kind} className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
              <span className="truncate">{resource.title || resource.url}</span>
            </a>
          </li>
        ))}
        <li>
          <button type="button" onClick={onAddResource} className="flex w-full items-center gap-2 rounded-md px-1.5 py-1 text-[13px] text-muted-foreground hover:bg-white/[0.04] hover:text-foreground">
            <Plus className="h-3.5 w-3.5" />
            Add link
          </button>
        </li>
      </ul>
      {error ? <p className="mt-1 text-xs text-destructive">{error}</p> : null}
    </section>
  );
}
