"use client";

import { deleteIssueTimeAction, logIssueTimeAction, startIssueTimerAction, stopIssueTimerAction } from "@/lib/actions";
import { formatDuration, parseDuration } from "@cline/helpers/time";
import type { IssueTimeEntryRecord } from "@cline/db";
import { Timer, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";

export function IssueTime({
  issueId,
  entries,
  rollupSeconds,
  open,
  onOpenChange,
  onRefresh,
}: {
  issueId: string;
  entries: IssueTimeEntryRecord[];
  rollupSeconds: number;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onRefresh: () => void;
}) {
  const [duration, setDuration] = useState("");
  const [loggedOn, setLoggedOn] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const durationRef = useRef<HTMLInputElement>(null);
  const running = entries.find((entry) => entry.running);

  useEffect(() => {
    if (open) durationRef.current?.focus();
  }, [open]);

  if (!open && entries.length === 0) return null;

  return (
    <section className="mt-4">
      {entries.length > 0 ? (
        <>
          <div className="flex items-center gap-2 py-1 text-[13px] font-medium text-foreground">
            Time
            <span className="text-[12px] font-normal text-muted-foreground">{formatDuration(rollupSeconds)}</span>
          </div>
          <ul className="flex flex-col">
            {entries.map((entry) => (
              <li key={entry.id} className="group -mx-2 flex items-center gap-2.5 rounded-md px-2 py-1.5 text-[13px] hover:bg-white/[0.04]">
                <Timer className={`h-3.5 w-3.5 shrink-0 ${entry.running ? "text-amber-300" : "text-muted-foreground"}`} />
                <span className="w-16 shrink-0">{entry.running ? "Running" : formatDuration(entry.durationSeconds ?? 0)}</span>
                <span className="min-w-0 flex-1 truncate text-muted-foreground">
                  {entry.loggedOn}
                  {entry.note ? ` · ${entry.note}` : ""}
                  <span className="ml-2 opacity-70">{entry.userName || entry.userEmail}</span>
                </span>
                <button
                  type="button"
                  aria-label="Delete time entry"
                  className="rounded p-0.5 text-muted-foreground opacity-0 transition-opacity hover:text-foreground group-hover:opacity-100"
                  onClick={() =>
                    void deleteIssueTimeAction(issueId, entry.id)
                      .then(() => onRefresh())
                      .catch((cause: unknown) => setError(cause instanceof Error ? cause.message : "Could not delete the entry"))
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
          id="issue-composer-time"
          className="mt-1 flex flex-wrap items-center gap-1.5 rounded-lg border border-white/[0.08] bg-white/[0.03] px-2 py-1.5"
          onKeyDown={(event) => {
            if (event.key === "Escape") onOpenChange(false);
          }}
          onSubmit={(event) => {
            event.preventDefault();
            const seconds = parseDuration(duration);
            if (!seconds) {
              setError("Use minutes, 1h 30m, or 1:30.");
              return;
            }
            void logIssueTimeAction({ issueId, durationSeconds: seconds, loggedOn: loggedOn || null, note })
              .then(() => {
                setDuration("");
                setNote("");
                setError(null);
                onRefresh();
                onOpenChange(false);
              })
              .catch((cause: unknown) => setError(cause instanceof Error ? cause.message : "Could not log time"));
          }}
        >
          <Timer className="h-3.5 w-3.5 text-muted-foreground" />
          <input ref={durationRef} value={duration} onChange={(event) => setDuration(event.target.value)} placeholder="1h 30m" aria-label="Duration" className="h-7 w-20 bg-transparent px-1 text-[13px] outline-none placeholder:text-muted-foreground/60" />
          <input value={loggedOn} onChange={(event) => setLoggedOn(event.target.value)} type="date" aria-label="Date" className="h-7 rounded-md bg-white/[0.05] px-1.5 text-[12px] outline-none" />
          <input value={note} onChange={(event) => setNote(event.target.value)} placeholder="Note (optional)" className="h-7 min-w-0 flex-1 bg-transparent px-1 text-[13px] outline-none placeholder:text-muted-foreground/60" />
          <button
            type="button"
            className="h-7 rounded-md px-2 text-[12px] text-muted-foreground hover:bg-white/[0.06] hover:text-foreground"
            onClick={() =>
              void (running ? stopIssueTimerAction(issueId) : startIssueTimerAction(issueId))
                .then(() => onRefresh())
                .catch((cause: unknown) => setError(cause instanceof Error ? cause.message : "Could not change the timer"))
            }
          >
            {running ? "Stop timer" : "Start timer"}
          </button>
          <button type="submit" className="h-7 rounded-md bg-white/[0.08] px-2.5 text-[12px] hover:bg-white/[0.12]">
            Log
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
