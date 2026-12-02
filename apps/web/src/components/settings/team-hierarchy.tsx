"use client";

import { moveTeamAction, updateTeamAction } from "@/lib/actions";
import type { TeamRecord } from "@cline/db";
import { toast } from "@cline/ui";
import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { SettingsRow, SettingsSection, SettingsSelect, SettingsSwitch, settingsPrimaryButtonClass } from "./settings-card";
import { TeamBadge, TeamSubpage, teamBase, type TeamLite } from "./team-settings-ui";

type Option = { id: string; name: string; key: string; depth: number; color: string; icon: string | null };

const FLAGS = [
  ["workflow", "Workflow", "Use the parent team's statuses"],
  ["labels", "Labels", "Use the parent team's labels"],
  ["cycles", "Cycles", "Follow the parent team's cycle schedule"],
  ["estimates", "Estimates", "Use the parent team's estimate scale"],
] as const;

export function TeamHierarchy({ team, lite, teams, subTeams, isAdmin }: { team: TeamRecord; lite: TeamLite; teams: Option[]; subTeams: Option[]; isAdmin: boolean }) {
  const router = useRouter();
  const [parent, setParent] = useState(team.parentTeamId ?? "");
  const [pending, setPending] = useState(false);

  async function run(task: () => Promise<unknown>, ok: string) {
    setPending(true);
    try {
      await task();
      toast(ok);
      router.refresh();
    } catch (error) {
      toast("Could not save", error instanceof Error ? error.message : "Could not save.");
    } finally {
      setPending(false);
    }
  }

  return (
    <TeamSubpage team={lite} title="Team hierarchy" description="Reflect your team structure and share workflows & settings. Sub-teams nest up to five levels.">
      <SettingsSection>
        <SettingsRow label="Parent team" description="Move this team under another team, or back to the workspace root">
          <SettingsSelect value={parent} onChange={(event) => setParent(event.target.value)} aria-label="Parent team" disabled={!isAdmin} className="w-52">
            <option value="">Workspace root</option>
            {teams
              .filter((item) => item.id !== team.id)
              .map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name} ({item.key}) · depth {item.depth}
                </option>
              ))}
          </SettingsSelect>
          <button type="button" className={settingsPrimaryButtonClass} disabled={!isAdmin || pending || parent === (team.parentTeamId ?? "")} onClick={() => void run(() => moveTeamAction(team.id, parent || null), "Team moved")}>
            Move
          </button>
        </SettingsRow>
      </SettingsSection>

      <SettingsSection title="Inherit from parent" description={team.parentTeamId ? "When a toggle is on, this team follows its parent for that setting." : "Available once this team sits under a parent team."}>
        {FLAGS.map(([flag, label, description]) => (
          <SettingsRow key={flag} label={label} description={description}>
            <SettingsSwitch
              checked={team.inherit[flag]}
              label={label}
              disabled={!isAdmin || pending || !team.parentTeamId}
              onCheckedChange={(checked) => void run(() => updateTeamAction({ id: team.id, inherit: { [flag]: checked } }), "Inheritance updated")}
            />
          </SettingsRow>
        ))}
      </SettingsSection>

      <SettingsSection title="Sub-teams">
        {subTeams.length === 0 ? <div className="px-4 py-6 text-center text-[13px] text-muted-foreground">No sub-teams.</div> : null}
        {subTeams.map((child) => (
          <Link key={child.id} href={teamBase(child.key)} className="group flex h-12 items-center gap-3 px-4 transition-colors hover:bg-white/[0.035]">
            <TeamBadge team={child} />
            <span className="flex-1 text-[13px] font-medium text-foreground">{child.name}</span>
            <span className="text-[12px] text-muted-foreground">{child.key}</span>
            <ChevronRight className="h-3.5 w-3.5 text-muted-foreground/70 group-hover:text-foreground" />
          </Link>
        ))}
      </SettingsSection>
    </TeamSubpage>
  );
}
