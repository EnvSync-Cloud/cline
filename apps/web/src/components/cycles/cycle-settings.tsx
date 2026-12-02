"use client";

import { ensureCyclesAction, updateTeamCycleSettingsAction } from "@/lib/actions";
import type { TeamCycleSettingsRecord } from "@cline/db";
import { Button, Switch, toast } from "@cline/ui";
import { useRouter } from "next/navigation";
import { useState } from "react";

const field = "h-8 w-24 rounded-md border border-border bg-card px-2 text-xs";

export function CycleSettingsForm({ teamId, settings }: { teamId: string; settings: TeamCycleSettingsRecord }) {
  const router = useRouter();
  const inherited = Boolean(settings.inheritedFrom);
  const [enabled, setEnabled] = useState(settings.enabled);
  const [durationWeeks, setDurationWeeks] = useState(settings.durationWeeks);
  const [startDay, setStartDay] = useState(settings.startDay);
  const [cooldownWeeks, setCooldownWeeks] = useState(settings.cooldownWeeks);
  const [upcomingCount, setUpcomingCount] = useState(settings.upcomingCount);
  const [autoAddStarted, setAutoAddStarted] = useState(settings.autoAddStarted);
  const [rolloverUnfinished, setRolloverUnfinished] = useState(settings.rolloverUnfinished);
  const [pending, setPending] = useState(false);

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
    <div className="flex flex-col gap-3">
      {inherited ? <p className="text-xs text-muted-foreground">This team inherits cycles from its parent. Change the parent team to edit these settings.</p> : null}
      <label className="flex items-center justify-between text-xs">
        Enabled
        <Switch checked={enabled} label="Enabled" disabled={inherited} onCheckedChange={setEnabled} />
      </label>
      <label className="flex items-center justify-between text-xs">
        Duration (1–8 weeks)
        <input className={field} type="number" min={1} max={8} value={durationWeeks} disabled={inherited} onChange={(event) => setDurationWeeks(Number(event.target.value))} />
      </label>
      <label className="flex items-center justify-between text-xs">
        Start day
        <select className={field} value={startDay} disabled={inherited} onChange={(event) => setStartDay(Number(event.target.value))}>
          {["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"].map((day, index) => (
            <option key={day} value={index}>
              {day}
            </option>
          ))}
        </select>
      </label>
      <label className="flex items-center justify-between text-xs">
        Cooldown weeks
        <input className={field} type="number" min={0} max={8} value={cooldownWeeks} disabled={inherited} onChange={(event) => setCooldownWeeks(Number(event.target.value))} />
      </label>
      <label className="flex items-center justify-between text-xs">
        Upcoming cycles
        <input className={field} type="number" min={0} max={8} value={upcomingCount} disabled={inherited} onChange={(event) => setUpcomingCount(Number(event.target.value))} />
      </label>
      <label className="flex items-center justify-between text-xs">
        Add started issues
        <Switch checked={autoAddStarted} label="Add started issues" disabled={inherited} onCheckedChange={setAutoAddStarted} />
      </label>
      <label className="flex items-center justify-between text-xs">
        Roll unfinished forward
        <Switch checked={rolloverUnfinished} label="Roll unfinished forward" disabled={inherited} onCheckedChange={setRolloverUnfinished} />
      </label>
      {inherited ? null : (
        <div className="flex gap-2">
          <Button
            disabled={pending}
            onClick={() =>
              void run(
                () => updateTeamCycleSettingsAction({ teamId, enabled, durationWeeks, startDay, cooldownWeeks, upcomingCount, autoAddStarted, rolloverUnfinished }),
                "Cycle settings saved",
              )
            }
          >
            Save
          </Button>
          <Button variant="outline" disabled={pending || !enabled} onClick={() => void run(() => ensureCyclesAction(teamId), "Upcoming cycles refreshed")}>
            Generate upcoming
          </Button>
        </div>
      )}
    </div>
  );
}
