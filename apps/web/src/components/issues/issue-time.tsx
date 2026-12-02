"use client";

import { deleteIssueTimeAction, logIssueTimeAction, startIssueTimerAction, stopIssueTimerAction } from "@/lib/actions";
import { formatDuration, parseDuration } from "@cline/helpers/time";
import type { IssueTimeEntryRecord } from "@cline/db";
import { Button } from "@cline/ui";
import { useState } from "react";

export function IssueTime({
  issueId,
  entries,
  rollupSeconds,
  onRefresh,
}: {
  issueId: string;
  entries: IssueTimeEntryRecord[];
  rollupSeconds: number;
  onRefresh: () => void;
}) {
  const [duration, setDuration] = useState("");
  const [loggedOn, setLoggedOn] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const running = entries.find((entry) => entry.running);

  return (
    <section className="mt-8">
      <div className="flex items-center justify-between">
        <h2 className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Time · {formatDuration(rollupSeconds)}</h2>
        {running ? (
          <Button size="sm" variant="outline" onClick={() => void stopIssueTimerAction(issueId).then(() => onRefresh()).catch((cause: unknown) => setError(cause instanceof Error ? cause.message : "Could not stop the timer"))}>
            Stop timer
          </Button>
        ) : (
          <Button size="sm" variant="outline" onClick={() => void startIssueTimerAction(issueId).then(() => onRefresh()).catch((cause: unknown) => setError(cause instanceof Error ? cause.message : "Could not start the timer"))}>
            Start timer
          </Button>
        )}
      </div>
      <ul className="mt-2 flex flex-col gap-1">
        {entries.map((entry) => (
          <li key={entry.id} className="flex items-center justify-between gap-2 text-xs">
            <span>
              {entry.running ? "Running" : formatDuration(entry.durationSeconds ?? 0)} · {entry.loggedOn}
              {entry.note ? ` · ${entry.note}` : ""}
              <span className="ml-2 text-muted-foreground">{entry.userName || entry.userEmail}</span>
            </span>
            <button
              type="button"
              className="text-muted-foreground hover:text-foreground"
              onClick={() =>
                void deleteIssueTimeAction(issueId, entry.id)
                  .then(() => onRefresh())
                  .catch((cause: unknown) => setError(cause instanceof Error ? cause.message : "Could not delete the entry"))
              }
            >
              Delete
            </button>
          </li>
        ))}
      </ul>
      <form
        className="mt-3 flex flex-wrap gap-2"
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
            })
            .catch((cause: unknown) => setError(cause instanceof Error ? cause.message : "Could not log time"));
        }}
      >
        <input value={duration} onChange={(event) => setDuration(event.target.value)} placeholder="1h 30m" aria-label="Duration" className="h-8 w-28 rounded-md border border-border bg-card px-2 text-xs" />
        <input value={loggedOn} onChange={(event) => setLoggedOn(event.target.value)} type="date" aria-label="Date" className="h-8 rounded-md border border-border bg-card px-2 text-xs" />
        <input value={note} onChange={(event) => setNote(event.target.value)} placeholder="Note" className="h-8 min-w-0 flex-1 rounded-md border border-border bg-card px-2 text-xs" />
        <Button type="submit" size="sm">
          Log
        </Button>
      </form>
      {error ? <p className="mt-2 text-xs text-destructive">{error}</p> : null}
    </section>
  );
}
