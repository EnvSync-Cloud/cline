"use client";

import { updateTeamAction } from "@/lib/actions";
import type { TeamRecord } from "@cline/db";
import { Emoji, toast } from "@cline/ui";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { SettingsRow, SettingsSection, SettingsSelect, settingsInputClass, settingsPrimaryButtonClass } from "./settings-card";
import { TeamSubpage, type TeamLite } from "./team-settings-ui";

export function TeamGeneral({ team, lite, isAdmin }: { team: TeamRecord; lite: TeamLite; isAdmin: boolean }) {
  const router = useRouter();
  const [name, setName] = useState(team.name);
  const [key, setKey] = useState(team.key);
  const [description, setDescription] = useState(team.description);
  const [icon, setIcon] = useState(team.icon ?? "");
  const [color, setColor] = useState(team.color);
  const [visibility, setVisibility] = useState(team.visibility);
  const [pending, setPending] = useState(false);
  const dirty = name !== team.name || key !== team.key || description !== team.description || icon !== (team.icon ?? "") || color !== team.color || visibility !== team.visibility;

  async function save() {
    setPending(true);
    try {
      await updateTeamAction({ id: team.id, name, key, description, icon: icon || null, color, visibility });
      toast("Team updated");
      if (key !== team.key) router.replace(`/settings/administration/teams/${key}/general`);
      router.refresh();
    } catch (error) {
      toast("Could not save", error instanceof Error ? error.message : "Could not save.");
    } finally {
      setPending(false);
    }
  }

  return (
    <TeamSubpage
      team={lite}
      title="General"
      description="Name, identifier, description, and visibility."
      actions={
        <button type="button" className={settingsPrimaryButtonClass} disabled={!isAdmin || !dirty || pending} onClick={() => void save()}>
          Save changes
        </button>
      }
    >
      <SettingsSection>
        <SettingsRow label="Team name" description="The name shown in the sidebar and issue pickers">
          <input className={`${settingsInputClass} w-56`} value={name} onChange={(event) => setName(event.target.value)} aria-label="Name" disabled={!isAdmin} />
        </SettingsRow>
        <SettingsRow label="Identifier" description="2–6 characters used in issue keys">
          <input className={`${settingsInputClass} w-28 uppercase`} value={key} onChange={(event) => setKey(event.target.value.toUpperCase())} aria-label="Shortcode" disabled={!isAdmin} />
        </SettingsRow>
        <SettingsRow label="Icon" description="An emoji shown next to the team name">
          <span className="flex items-center gap-2">
            {icon ? <Emoji value={icon} className="text-base" /> : null}
            <input className={`${settingsInputClass} w-24`} value={icon} onChange={(event) => setIcon(event.target.value)} placeholder="Emoji" aria-label="Icon" disabled={!isAdmin} />
          </span>
        </SettingsRow>
        <SettingsRow label="Color" description="Used when the team has no icon">
          <span className="flex items-center gap-2">
            <span className="h-4 w-4 rounded" style={{ background: color }} />
            <input className={`${settingsInputClass} w-28`} value={color} onChange={(event) => setColor(event.target.value)} aria-label="Color" disabled={!isAdmin} />
          </span>
        </SettingsRow>
        <SettingsRow label="Visibility" description="Who can find and open this team">
          <SettingsSelect value={visibility} onChange={(event) => setVisibility(event.target.value as typeof visibility)} aria-label="Visibility" disabled={!isAdmin}>
            <option value="public">Public — every member</option>
            <option value="restricted">Restricted — members and parent team</option>
            <option value="private">Private — members only</option>
          </SettingsSelect>
        </SettingsRow>
        <div className="px-4 py-3">
          <div className="text-[13px] font-medium text-foreground">Description</div>
          <textarea
            className={`${settingsInputClass} mt-2 h-20 w-full resize-none py-2`}
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            aria-label="Description"
            placeholder="What this team works on"
            disabled={!isAdmin}
            maxLength={280}
          />
        </div>
      </SettingsSection>
    </TeamSubpage>
  );
}
