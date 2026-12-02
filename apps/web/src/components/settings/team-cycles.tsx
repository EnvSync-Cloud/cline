"use client";

import { ensureCyclesAction, updateTeamCycleSettingsAction } from "@/lib/actions";
import type { TeamCycleSettingsRecord } from "@cline/db";
import { toast } from "@cline/ui";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { SettingsRow, SettingsSection, SettingsSelect, SettingsSwitch, settingsButtonClass, settingsInputClass, settingsPrimaryButtonClass } from "./settings-card";
import { TeamSubpage, TreeRows, type TeamLite } from "./team-settings-ui";

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

export function TeamCycles({ team, settings, isAdmin }: { team: TeamLite; settings: TeamCycleSettingsRecord; isAdmin: boolean }) {
  const router = useRouter();
  const inherited = Boolean(settings.inheritedFrom);
  const locked = inherited || !isAdmin;
  const [enabled, setEnabled] = useState(settings.enabled);
  const [durationWeeks, setDurationWeeks] = useState(settings.durationWeeks);
  const [startDay, setStartDay] = useState(settings.startDay);
  const [cooldownWeeks, setCooldownWeeks] = useState(settings.cooldownWeeks);
  const [upcomingCount, setUpcomingCount] = useState(settings.upcomingCount);
  const [autoAddStarted, setAutoAddStarted] = useState(settings.autoAddStarted);
  const [rolloverUnfinished, setRolloverUnfinished] = useState(settings.rolloverUnfinished);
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

  const number = (value: number, set: (next: number) => void, min: number, max: number, label: string) => (
    <input className={`${settingsInputClass} w-20`} type="number" min={min} max={max} value={value} disabled={locked} aria-label={label} onChange={(event) => set(Number(event.target.value))} />
  );

  return (
    <TeamSubpage
      team={team}
      title="Cycles"
      description="Focus your team over short, time-boxed windows."
      actions={
        locked ? null : (
          <>
            <button type="button" className={settingsButtonClass} disabled={pending || !enabled} onClick={() => void run(() => ensureCyclesAction(team.id), "Upcoming cycles refreshed")}>
              Generate upcoming
            </button>
            <button
              type="button"
              className={settingsPrimaryButtonClass}
              disabled={pending}
              onClick={() => void run(() => updateTeamCycleSettingsAction({ teamId: team.id, enabled, durationWeeks, startDay, cooldownWeeks, upcomingCount, autoAddStarted, rolloverUnfinished }), "Cycle settings saved")}
            >
              Save changes
            </button>
          </>
        )
      }
    >
      {inherited ? <p className="text-[13px] text-muted-foreground">This team inherits cycles from its parent. Change the parent team or turn off cycle inheritance to edit these settings.</p> : null}
      <SettingsSection>
        <SettingsRow label="Enable cycles" description="Schedule repeating cycles for this team">
          <SettingsSwitch checked={enabled} label="Enable cycles" disabled={locked} onCheckedChange={setEnabled} />
        </SettingsRow>
        {enabled ? (
          <TreeRows>
            <SettingsRow label="Cycle duration" description="Length of each cycle, 1–8 weeks">
              {number(durationWeeks, setDurationWeeks, 1, 8, "Duration in weeks")}
            </SettingsRow>
            <SettingsRow label="Cycles start on" description="Weekday each cycle begins">
              <SettingsSelect value={startDay} disabled={locked} aria-label="Start day" onChange={(event) => setStartDay(Number(event.target.value))}>
                {DAYS.map((day, index) => (
                  <option key={day} value={index}>
                    {day}
                  </option>
                ))}
              </SettingsSelect>
            </SettingsRow>
            <SettingsRow label="Cooldown" description="Weeks between cycles">
              {number(cooldownWeeks, setCooldownWeeks, 0, 8, "Cooldown weeks")}
            </SettingsRow>
            <SettingsRow label="Upcoming cycles" description="How many future cycles to create ahead of time">
              {number(upcomingCount, setUpcomingCount, 0, 8, "Upcoming cycles")}
            </SettingsRow>
          </TreeRows>
        ) : null}
      </SettingsSection>
      {enabled ? (
        <SettingsSection title="Automation">
          <SettingsRow label="Add started issues" description="Automatically add issues to the current cycle when work starts">
            <SettingsSwitch checked={autoAddStarted} label="Add started issues" disabled={locked} onCheckedChange={setAutoAddStarted} />
          </SettingsRow>
          <SettingsRow label="Roll unfinished forward" description="Move unfinished issues into the next cycle when a cycle ends">
            <SettingsSwitch checked={rolloverUnfinished} label="Roll unfinished forward" disabled={locked} onCheckedChange={setRolloverUnfinished} />
          </SettingsRow>
        </SettingsSection>
      ) : null}
    </TeamSubpage>
  );
}
