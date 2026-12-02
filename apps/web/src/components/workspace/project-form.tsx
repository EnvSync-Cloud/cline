"use client";

import type { MemberItem, TeamItem } from "@cline/db";
import { Button, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@cline/ui";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useDisplayName } from "@/components/providers/preferences-provider";
import { createProjectAction } from "@/lib/actions";

export function ProjectForm({ teams, members }: { teams: TeamItem[]; members: MemberItem[] }) {
  const router = useRouter();
  const nameOf = useDisplayName();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [summary, setSummary] = useState("");
  const [teamId, setTeamId] = useState(teams[0]?.id ?? "none");
  const [leadId, setLeadId] = useState("none");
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
        void createProjectAction({
          name,
          summary,
          teamId: teamId === "none" ? null : teamId,
          leadId: leadId === "none" ? null : leadId,
        })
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
      <Select value={teamId} onValueChange={setTeamId}>
        <SelectTrigger className="w-36" aria-label="Team">
          <SelectValue placeholder="Team" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="none">No team</SelectItem>
          {teams.map((team) => (
            <SelectItem key={team.id} value={team.id}>
              {team.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Select value={leadId} onValueChange={setLeadId}>
        <SelectTrigger className="w-40" aria-label="Lead">
          <SelectValue placeholder="Lead" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="none">No lead</SelectItem>
          {members.map((member) => (
            <SelectItem key={member.id} value={member.id}>
              {nameOf(member)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Button size="sm" type="submit" disabled={pending}>
        Create
      </Button>
    </form>
  );
}
