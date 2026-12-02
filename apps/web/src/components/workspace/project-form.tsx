"use client";

import type { MemberItem, TeamItem } from "@cline/db";
import { Button } from "@cline/ui";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { createProjectAction } from "@/lib/actions";

export function ProjectForm({ teams, members }: { teams: TeamItem[]; members: MemberItem[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [summary, setSummary] = useState("");
  const [teamId, setTeamId] = useState(teams[0]?.id ?? "");
  const [leadId, setLeadId] = useState("");
  const [pending, setPending] = useState(false);

  if (!open) {
    return (
      <Button size="sm" onClick={() => setOpen(true)}>
        New project
      </Button>
    );
  }

  return (
    <form
      className="flex flex-wrap items-center gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        setPending(true);
        void createProjectAction({ name, summary, teamId: teamId || null, leadId: leadId || null })
          .then(() => {
            setName("");
            setSummary("");
            setOpen(false);
            router.refresh();
          })
          .finally(() => setPending(false));
      }}
    >
      <input value={name} onChange={(event) => setName(event.target.value)} placeholder="Project name" className="h-8 rounded-md border border-border bg-card px-2 text-xs" required />
      <input value={summary} onChange={(event) => setSummary(event.target.value)} placeholder="Summary" className="h-8 rounded-md border border-border bg-card px-2 text-xs" />
      <select value={teamId} onChange={(event) => setTeamId(event.target.value)} className="h-8 rounded-md border border-border bg-card px-2 text-xs">
        <option value="">No team</option>
        {teams.map((team) => (
          <option key={team.id} value={team.id}>
            {team.name}
          </option>
        ))}
      </select>
      <select value={leadId} onChange={(event) => setLeadId(event.target.value)} className="h-8 rounded-md border border-border bg-card px-2 text-xs">
        <option value="">No lead</option>
        {members.map((member) => (
          <option key={member.id} value={member.id}>
            {member.name || member.email}
          </option>
        ))}
      </select>
      <Button size="sm" type="submit" disabled={pending}>
        Create
      </Button>
    </form>
  );
}
