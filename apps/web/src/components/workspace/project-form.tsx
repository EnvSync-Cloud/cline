"use client";

import type { MemberItem, ProjectTemplateRecord, TeamItem } from "@cline/db";
import { Dialog, DialogContent, DialogTitle, toast } from "@cline/ui";
import { CalendarDays, LayoutTemplate, Plus, UserRound, Users } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Initials, ghostButtonClass } from "@/components/linear/chrome";
import { Picker, propertyPillClass } from "@/components/linear/picker";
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
  const [teamIds, setTeamIds] = useState<string[]>(defaultTeamId ? [defaultTeamId] : teams[0] ? [teams[0].id] : []);
  const [leadId, setLeadId] = useState<string | null>(null);
  const [templateId, setTemplateId] = useState<string | null>(null);
  const [startDate, setStartDate] = useState("");
  const [targetDate, setTargetDate] = useState("");
  const [pending, setPending] = useState(false);
  const lead = members.find((member) => member.id === leadId);
  const teamLabel = teamIds.length === 0 ? "Teams" : teamIds.length === 1 ? (teams.find((team) => team.id === teamIds[0])?.name ?? "Team") : `${teamIds.length} teams`;
  const template = templates.find((item) => item.id === templateId);

  function submit() {
    if (!name.trim()) return;
    setPending(true);
    void createProjectAction({
      name,
      summary,
      teamIds,
      teamId: teamIds[0] ?? null,
      leadId,
      templateId,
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
      .catch((error: unknown) => toast("Could not create project", error instanceof Error ? error.message : undefined))
      .finally(() => setPending(false));
  }

  return (
    <>
      <button type="button" className={ghostButtonClass} onClick={() => setOpen(true)}>
        <Plus />
        New project
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="top-[14%] w-[min(46rem,calc(100vw-2rem))] p-0">
          <form
            onSubmit={(event) => {
              event.preventDefault();
              submit();
            }}
          >
            <div className="flex items-center gap-1.5 px-4 pt-3 text-[12px] text-muted-foreground">
              <span className="rounded border border-border px-1.5 py-0.5">{teamLabel}</span>
              <span>›</span>
              <DialogTitle className="text-[12px] font-normal text-foreground">New project</DialogTitle>
            </div>
            <div className="px-4 pt-4">
              <input
                autoFocus
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder="Project name"
                className="w-full bg-transparent text-[20px] font-semibold outline-none placeholder:text-muted-foreground/60"
                required
              />
              <input
                value={summary}
                onChange={(event) => setSummary(event.target.value)}
                placeholder="Add a short summary..."
                className="mt-2 w-full bg-transparent text-[14px] outline-none placeholder:text-muted-foreground/60"
              />
            </div>
            <div className="flex flex-wrap items-center gap-1.5 px-4 py-4">
              <Picker
                trigger={
                  <button type="button" className={propertyPillClass}>
                    <Users className="h-3.5 w-3.5 text-muted-foreground" />
                    {teamLabel}
                  </button>
                }
                placeholder="Change teams..."
                multi
                selected={teamIds}
                groups={[{ options: teams.map((team) => ({ id: team.id, label: team.name, icon: <span className="h-2.5 w-2.5 rounded-sm" style={{ background: team.color }} /> })) }]}
                onSelect={(id) => setTeamIds((current) => (current.includes(id) ? current.filter((item) => item !== id) : [...current, id]))}
              />
              <Picker
                trigger={
                  <button type="button" className={propertyPillClass}>
                    {lead ? <Initials name={nameOf(lead)} size={14} /> : <UserRound className="h-3.5 w-3.5 text-muted-foreground" />}
                    {lead ? nameOf(lead) : "Lead"}
                  </button>
                }
                placeholder="Set lead..."
                selected={[leadId ?? "none"]}
                groups={[
                  { options: [{ id: "none", label: "No lead", icon: <UserRound className="h-3.5 w-3.5" /> }] },
                  { heading: "Users", options: members.map((member) => ({ id: member.id, label: nameOf(member), icon: <Initials name={nameOf(member)} size={16} />, keywords: [member.email] })) },
                ]}
                onSelect={(id) => setLeadId(id === "none" ? null : id)}
              />
              <label className={propertyPillClass}>
                <CalendarDays className="h-3.5 w-3.5 text-muted-foreground" />
                <span className={startDate ? "" : "text-muted-foreground"}>Start</span>
                <input type="date" value={startDate} onChange={(event) => setStartDate(event.target.value)} aria-label="Start date" className="w-[7.5rem] bg-transparent text-[12px] outline-none [color-scheme:dark]" />
              </label>
              <label className={propertyPillClass}>
                <CalendarDays className="h-3.5 w-3.5 text-muted-foreground" />
                <span className={targetDate ? "" : "text-muted-foreground"}>Target</span>
                <input type="date" value={targetDate} onChange={(event) => setTargetDate(event.target.value)} aria-label="Target date" className="w-[7.5rem] bg-transparent text-[12px] outline-none [color-scheme:dark]" />
              </label>
              {templates.length > 0 ? (
                <Picker
                  trigger={
                    <button type="button" className={propertyPillClass}>
                      <LayoutTemplate className="h-3.5 w-3.5 text-muted-foreground" />
                      {template ? template.name : "Template"}
                    </button>
                  }
                  placeholder="Choose template..."
                  selected={[templateId ?? "none"]}
                  groups={[{ options: [{ id: "none", label: "No template" }, ...templates.map((item) => ({ id: item.id, label: item.name }))] }]}
                  onSelect={(id) => setTemplateId(id === "none" ? null : id)}
                />
              ) : null}
            </div>
            <div className="flex items-center justify-end gap-2 border-t border-border/70 px-4 py-3">
              <button type="button" className={ghostButtonClass} onClick={() => setOpen(false)}>
                Cancel
              </button>
              <button type="submit" disabled={pending || !name.trim()} className="inline-flex h-7 items-center rounded-md bg-primary px-3 text-[12px] font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50">
                Create project
              </button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
