"use client";

import { saveViewAction } from "@/lib/actions";
import type { TeamItem, ViewItem } from "@cline/db";
import { Button, Input, toast } from "@cline/ui";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

const fieldClass = "h-8 rounded-md border border-border bg-card px-2 text-xs";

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

