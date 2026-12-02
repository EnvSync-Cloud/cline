"use client";

import { completeSprintAction, createSprintAction, runDeployAction, setIssueSprintAction, startSprintAction } from "@/lib/actions";
import type { DeployBindingRecord, SprintRecord, TeamItem } from "@cline/db";
import { Button, Input, toast } from "@cline/ui";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

const field = "h-8 rounded-md border border-border bg-card px-2 text-xs";

export function SprintPlanner({
  sprints,
  teams,
  teamId,
  backlog,
  sprint,
  sprintIssues,
  bindings,
  basePath,
}: {
  sprints: SprintRecord[];
  teams: TeamItem[];
  teamId: string | null;
  backlog: { id: string; title: string; state: string }[];
  sprint: SprintRecord | null;
  sprintIssues: { id: string; title: string; state: string }[];
  bindings: DeployBindingRecord[];
  basePath: string;
}) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [goal, setGoal] = useState("");
  const [carry, setCarry] = useState<"backlog" | "next">("backlog");
  const [pending, setPending] = useState(false);

  function href(nextTeam: string | null, nextSprint?: string | null) {
    const params = new URLSearchParams();
    if (nextTeam) params.set("team", nextTeam);
    if (nextSprint) params.set("sprint", nextSprint);
    const query = params.toString();
    return query ? `${basePath}?${query}` : basePath;
  }

  async function run(work: () => Promise<unknown>, ok: string) {
    setPending(true);
    try {
      await work();
      toast(ok);
      router.refresh();
    } catch (error) {
      toast("Could not save", error instanceof Error ? error.message : "Could not save.");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-4 px-6 py-6">
      <div className="flex flex-wrap gap-2">
        <select className={field} value={teamId ?? ""} onChange={(event) => router.push(href(event.target.value || null))} aria-label="Team">
          <option value="">All teams</option>
          {teams.map((team) => (
            <option key={team.id} value={team.id}>
              {team.name}
            </option>
          ))}
        </select>
        <select className={field} value={sprint?.id ?? ""} onChange={(event) => router.push(href(teamId, event.target.value || null))} aria-label="Sprint">
          <option value="">Choose a sprint</option>
          {sprints.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name} · {item.status}
            </option>
          ))}
        </select>
      </div>
      <form
        className="flex flex-wrap gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          void run(async () => {
            const created = await createSprintAction({ name, goal, teamId });
            setName("");
            setGoal("");
            router.push(href(teamId, created.id));
          }, "Sprint planned");
        }}
      >
        <Input value={name} onChange={(event) => setName(event.target.value)} placeholder="Sprint name" required />
        <Input value={goal} onChange={(event) => setGoal(event.target.value)} placeholder="Goal" />
        <Button type="submit" disabled={pending}>
          Plan sprint
        </Button>
      </form>
      {sprint ? (
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span>
            {sprint.name} · {sprint.status} · {sprint.openCount} open / {sprint.issueCount}
          </span>
          {sprint.status === "planned" ? (
            <Button size="sm" disabled={pending} onClick={() => void run(() => startSprintAction(sprint.id), "Sprint started")}>
              Start
            </Button>
          ) : null}
          {sprint.status !== "completed" ? (
            <>
              <select className={field} value={carry} onChange={(event) => setCarry(event.target.value as typeof carry)} aria-label="Carry unfinished">
                <option value="backlog">Carry unfinished to backlog</option>
                <option value="next">Carry unfinished to the next sprint</option>
              </select>
              <Button size="sm" disabled={pending} onClick={() => void run(() => completeSprintAction(sprint.id, carry), "Sprint completed")}>
                Complete
              </Button>
            </>
          ) : null}
          {bindings.map((binding) => (
            <Button key={binding.id} size="sm" variant="outline" disabled={pending} onClick={() => void run(() => runDeployAction({ bindingId: binding.id, sprintId: sprint.id, trigger: "sprint_complete" }), "Deploy started")}>
              Deploy
            </Button>
          ))}
        </div>
      ) : null}
      <div className="grid gap-6 md:grid-cols-2">
        <section>
          <h2 className="text-sm font-medium">Backlog</h2>
          <ul className="mt-2 flex flex-col gap-1">
            {backlog.map((issue) => (
              <li key={issue.id} className="flex items-center justify-between gap-2 text-sm">
                <Link href={`/issues/${issue.id}`} className="truncate hover:underline">
                  {issue.title}
                </Link>
                {sprint && sprint.status !== "completed" ? (
                  <Button size="sm" variant="ghost" onClick={() => void run(() => setIssueSprintAction(issue.id, sprint.id), "Added to sprint")}>
                    Add
                  </Button>
                ) : null}
              </li>
            ))}
            {teamId && backlog.length === 0 ? <li className="text-xs text-muted-foreground">Backlog is empty.</li> : null}
            {!teamId ? <li className="text-xs text-muted-foreground">Choose a team to plan its backlog.</li> : null}
          </ul>
        </section>
        <section>
          <h2 className="text-sm font-medium">Sprint</h2>
          <ul className="mt-2 flex flex-col gap-1">
            {sprintIssues.map((issue) => (
              <li key={issue.id} className="flex items-center justify-between gap-2 text-sm">
                <Link href={`/issues/${issue.id}`} className="truncate hover:underline">
                  {issue.title}
                </Link>
                <span className="text-xs text-muted-foreground">{issue.state}</span>
                {sprint && sprint.status !== "completed" ? (
                  <Button size="sm" variant="ghost" onClick={() => void run(() => setIssueSprintAction(issue.id, null), "Moved to backlog")}>
                    Remove
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}
