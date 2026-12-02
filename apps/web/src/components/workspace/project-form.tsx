"use client";

import type { MemberItem, ProjectTemplateRecord, TeamItem } from "@cline/db";
import { Button, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@cline/ui";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useDisplayName } from "@/components/providers/preferences-provider";
import { createProjectAction } from "@/lib/actions";

export function ProjectForm({
  teams,
  members,
  templates = [],
  defaultTeamId,
}: {
  teams: TeamItem[];
  members: MemberItem[];
  templates?: ProjectTemplateRecord[];
  defaultTeamId?: string | null;
}) {
  const router = useRouter();
  const nameOf = useDisplayName();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [summary, setSummary] = useState("");
  const [teamIds, setTeamIds] = useState<string[]>(defaultTeamId ? [defaultTeamId] : []);
  const [leadId, setLeadId] = useState("none");
  const [templateId, setTemplateId] = useState("none");
  const [startDate, setStartDate] = useState("");
  const [targetDate, setTargetDate] = useState("");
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
          teamIds,
          teamId: teamIds[0] ?? null,
          leadId: leadId === "none" ? null : leadId,
          templateId: templateId === "none" ? null : templateId,
          startDate: startDate || null,
          targetDate: targetDate || null,
        })
          .then((project) => {
            setName("");
            setSummary("");
            setOpen(false);
            router.push(`/projects/${project.id}`);
            router.refresh();
          })
          .finally(() => setPending(false));
      }}
    >
      <input value={name} onChange={(event) => setName(event.target.value)} placeholder="Project name" className="h-8 rounded-md border border-border bg-card px-2 text-xs" required />
      <input value={summary} onChange={(event) => setSummary(event.target.value)} placeholder="Summary" className="h-8 rounded-md border border-border bg-card px-2 text-xs" />
      <fieldset className="flex max-w-xs flex-wrap gap-1 rounded-md border border-border px-2 py-1">
        <legend className="px-1 text-[10px] text-muted-foreground">Teams</legend>
        {teams.map((team) => (
          <label key={team.id} className="flex items-center gap-1 text-[11px]">
            <input
              type="checkbox"
              checked={teamIds.includes(team.id)}
              onChange={(event) => setTeamIds((current) => (event.target.checked ? [...current, team.id] : current.filter((id) => id !== team.id)))}
            />
            {team.name}
          </label>
        ))}
      </fieldset>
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
      {templates.length > 0 ? (
        <Select value={templateId} onValueChange={setTemplateId}>
          <SelectTrigger className="w-40" aria-label="Template">
            <SelectValue placeholder="Template" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="none">No template</SelectItem>
            {templates.map((template) => (
              <SelectItem key={template.id} value={template.id}>
                {template.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      ) : null}
      <input type="date" value={startDate} onChange={(event) => setStartDate(event.target.value)} aria-label="Start date" className="h-8 rounded-md border border-border bg-card px-2 text-xs" />
      <input type="date" value={targetDate} onChange={(event) => setTargetDate(event.target.value)} aria-label="Target date" className="h-8 rounded-md border border-border bg-card px-2 text-xs" />
      <Button size="sm" type="submit" disabled={pending}>
        Create
      </Button>
    </form>
  );
}
