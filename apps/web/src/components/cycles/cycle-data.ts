import type { BoardIssue, CycleItem } from "@cline/db";
import { dayNumber, dayOf, enumerateDays, pct, type CycleStatus } from "./cycle-utils";

export type CycleSummary = {
  cycle: CycleItem;
  status: CycleStatus;
  teamName: string | null;
  teamColor: string | null;
  total: number;
  done: number;
  started: number;
  percent: number;
  /** Cumulative completed per day up to today (null afterwards). */
  spark: (number | null)[];
};

export function summarizeCycles(cycles: CycleItem[], issues: BoardIssue[], teams: { id: string; name: string; color: string }[], today: string): CycleSummary[] {
  const byCycle = new Map<string, BoardIssue[]>();
  for (const issue of issues) {
    if (!issue.cycleId) continue;
    const list = byCycle.get(issue.cycleId) ?? [];
    list.push(issue);
    byCycle.set(issue.cycleId, list);
  }
  const teamById = new Map(teams.map((team) => [team.id, team]));
  return cycles.map((cycle) => {
    const list = byCycle.get(cycle.id) ?? [];
    const done = list.filter((issue) => issue.state === "Done").length;
    const started = list.filter((issue) => issue.state === "In Progress").length;
    const start = dayOf(cycle.startsAt);
    const end = dayOf(cycle.endsAt);
    let spark: (number | null)[] = [];
    if (start && end) {
      const days = enumerateDays(start, end, 60);
      spark = days.map((day) => {
        if (day > today) return null;
        return list.filter((issue) => issue.state === "Done" && (dayOf(issue.completedAt) ?? today) <= day).length;
      });
      if (dayNumber(end) < dayNumber(start)) spark = [];
    }
    const team = cycle.teamId ? teamById.get(cycle.teamId) : undefined;
    const status = (cycle.status === "active" || cycle.status === "completed" ? cycle.status : "upcoming") as CycleStatus;
    return { cycle, status, teamName: team?.name ?? null, teamColor: team?.color ?? null, total: list.length, done, started, percent: pct(done, list.length), spark };
  });
}

