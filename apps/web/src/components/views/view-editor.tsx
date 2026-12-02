"use client";

import { deleteViewAction, saveViewAction } from "@/lib/actions";
import type { TeamItem, ViewIssueRow, ViewItem } from "@cline/db";
import { Button, Input, Textarea, toast } from "@cline/ui";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

const FIELDS = ["state", "category", "assignee", "team", "project", "label", "priority", "estimate", "createdWithin", "updatedWithin", "dueBefore", "cycle", "sprint", "release", "hasAssignee"] as const;
const OPS = ["eq", "neq", "within", "before", "is"] as const;
const fieldClass = "h-8 rounded-md border border-border bg-card px-2 text-xs";

type Clause = { field: (typeof FIELDS)[number]; op: (typeof OPS)[number]; value: string };

export function ViewList({ views, teams }: { views: ViewItem[]; teams: TeamItem[] }) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [scope, setScope] = useState<"personal" | "team" | "workspace">("personal");
  const [teamId, setTeamId] = useState("");
  const [pending, setPending] = useState(false);
  return (
    <div className="mx-auto max-w-3xl px-6 py-6">
      <form
        className="mb-6 flex flex-wrap gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          setPending(true);
          void saveViewAction({ name, scope, teamId: teamId || null, layout: "list", filters: { all: [] } })
            .then((view) => router.push(`/views/${view.id}`))
            .catch((error: unknown) => toast("Could not save", error instanceof Error ? error.message : "Could not save."))
            .finally(() => setPending(false));
        }}
      >
        <Input value={name} onChange={(event) => setName(event.target.value)} placeholder="View name" required />
        <select className={fieldClass} value={scope} onChange={(event) => setScope(event.target.value as typeof scope)} aria-label="Scope">
          <option value="personal">Personal</option>
          <option value="team">Team</option>
          <option value="workspace">Workspace</option>
        </select>
        {scope === "team" ? (
          <select className={fieldClass} value={teamId} onChange={(event) => setTeamId(event.target.value)} aria-label="Team">
            <option value="">Choose a team</option>
            {teams.map((team) => (
              <option key={team.id} value={team.id}>
                {team.name}
              </option>
            ))}
          </select>
        ) : null}
        <Button type="submit" disabled={pending}>
          Create
        </Button>
      </form>
      <ul>
        {views.map((view) => (
          <li key={view.id} className="border-b border-border py-3">
            <Link href={view.layout === "board" ? `/?view=${view.id}` : `/views/${view.id}`} className="text-sm hover:underline">
              {view.name}
            </Link>
            <p className="text-xs text-muted-foreground">
              {view.scope}
              {view.shared ? " · shared" : ""} · {view.layout}
            </p>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function ViewEditor({ view, issues, teams, isAdmin }: { view: ViewItem; issues: ViewIssueRow[]; teams: TeamItem[]; isAdmin: boolean }) {
  const router = useRouter();
  const [name, setName] = useState(view.name);
  const [description, setDescription] = useState(view.description);
  const [scope, setScope] = useState(view.scope);
  const [teamId, setTeamId] = useState(view.teamId ?? "");
  const [layout, setLayout] = useState(view.layout);
  const [shared, setShared] = useState(view.shared);
  const [clauses, setClauses] = useState<Clause[]>(
    (view.filters.all ?? []).map((clause) => ({
      field: FIELDS.includes(clause.field as Clause["field"]) ? (clause.field as Clause["field"]) : "state",
      op: OPS.includes(clause.op as Clause["op"]) ? (clause.op as Clause["op"]) : "eq",
      value: clause.value == null ? "" : String(clause.value),
    })),
  );
  const [pending, setPending] = useState(false);
  const locked = view.scope === "workspace" && view.name === "All issues";

  async function save() {
    setPending(true);
    try {
      await saveViewAction({
        id: view.id,
        name,
        description,
        scope,
        teamId: teamId || null,
        layout,
        shared,
        filters: { all: clauses.filter((clause) => clause.value || clause.field === "hasAssignee"), any: [] },
      });
      toast("View saved");
      router.refresh();
    } catch (error) {
      toast("Could not save", error instanceof Error ? error.message : "Could not save.");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-4 px-6 py-6">
      <Input value={name} onChange={(event) => setName(event.target.value)} aria-label="Name" disabled={locked} />
      <Textarea value={description} onChange={(event) => setDescription(event.target.value)} aria-label="Description" />
      <div className="flex flex-wrap gap-2">
        <select className={fieldClass} value={scope} onChange={(event) => setScope(event.target.value as typeof scope)} disabled={locked || (!isAdmin && scope === "workspace")}>
          <option value="personal">Personal</option>
          <option value="team">Team</option>
          <option value="workspace">Workspace</option>
        </select>
        <select className={fieldClass} value={teamId} onChange={(event) => setTeamId(event.target.value)} aria-label="Team">
          <option value="">No team</option>
          {teams.map((team) => (
            <option key={team.id} value={team.id}>
              {team.name}
            </option>
          ))}
        </select>
        <select className={fieldClass} value={layout} onChange={(event) => setLayout(event.target.value as typeof layout)}>
          <option value="list">List</option>
          <option value="board">Board</option>
        </select>
        <label className="flex items-center gap-1 text-xs">
          <input type="checkbox" checked={shared} onChange={(event) => setShared(event.target.checked)} /> Shared
        </label>
      </div>
      <div className="flex flex-col gap-2">
        {clauses.map((clause, index) => (
          <div key={`${clause.field}-${index}`} className="flex gap-2">
            <select
              className={fieldClass}
              value={clause.field}
              onChange={(event) => setClauses((current) => current.map((item, itemIndex) => (itemIndex === index ? { ...item, field: event.target.value as Clause["field"] } : item)))}
            >
              {FIELDS.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
            <select
              className={fieldClass}
              value={clause.op}
              onChange={(event) => setClauses((current) => current.map((item, itemIndex) => (itemIndex === index ? { ...item, op: event.target.value as Clause["op"] } : item)))}
            >
              {OPS.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
            <Input
              value={clause.value}
              onChange={(event) => setClauses((current) => current.map((item, itemIndex) => (itemIndex === index ? { ...item, value: event.target.value } : item)))}
              placeholder="Value"
            />
            <Button size="sm" variant="ghost" onClick={() => setClauses((current) => current.filter((_, itemIndex) => itemIndex !== index))}>
              Remove
            </Button>
          </div>
        ))}
        <div className="flex gap-2">
          <Button size="sm" variant="secondary" onClick={() => setClauses((current) => [...current, { field: "team", op: "eq", value: "" }])}>
            Add filter
          </Button>
          <Button
            size="sm"
            variant="secondary"
            onClick={() =>
              setClauses([
                { field: "team", op: "eq", value: teamId },
                { field: "createdWithin", op: "within", value: "7d" },
              ])
            }
          >
            Team, created in 7 days
          </Button>
        </div>
      </div>
      <div className="flex gap-2">
        <Button disabled={pending} onClick={() => void save()}>
          Save
        </Button>
        {layout === "board" ? (
          <Link href={`/?view=${view.id}`} className="inline-flex h-8 items-center rounded-md border border-border px-3 text-xs">
            Open board
          </Link>
        ) : null}
        {locked ? null : (
          <Button
            variant="destructive"
            disabled={pending}
            onClick={() =>
              void deleteViewAction(view.id)
                .then(() => router.push("/views"))
                .catch((error: unknown) => toast("Could not delete", error instanceof Error ? error.message : "Could not delete."))
            }
          >
            Delete
          </Button>
        )}
      </div>
      <ul className="mt-4">
        {issues.map((issue) => (
          <li key={issue.id} className="border-b border-border py-2 text-sm">
            <Link href={`/issues/${issue.id}`} className="hover:underline">
              {issue.title}
            </Link>
            <span className="ml-2 text-xs text-muted-foreground">{issue.state}</span>
          </li>
        ))}
        {issues.length === 0 ? <li className="text-xs text-muted-foreground">No issues match this view.</li> : null}
      </ul>
    </div>
  );
}
