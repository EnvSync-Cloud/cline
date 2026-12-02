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
  /** Issues neither started nor completed. */
  unstarted: number;
  /** Sum of estimates in scope, and completed. */
  points: number;
  pointsDone: number;
  /** Linear-style success: completed = 100%, started = 25%, the rest 0%. */
  success: number;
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
    const points = list.reduce((sum, issue) => sum + (issue.estimate ?? 0), 0);
    const pointsDone = list.reduce((sum, issue) => sum + (issue.state === "Done" ? (issue.estimate ?? 0) : 0), 0);
    const success = list.length > 0 ? Math.round(((done + started * 0.25) / list.length) * 100) : 0;
    return {
      cycle,
      status,
      teamName: team?.name ?? null,
      teamColor: team?.color ?? null,
      total: list.length,
      done,
      started,
      percent: pct(done, list.length),
      unstarted: Math.max(0, list.length - done - started),
      points,
      pointsDone,
      success,
      spark,
    };
  });
}


export type CycleVelocity = {
  /** Completed cycles the averages are based on (up to the last three). */
  sample: number;
  /** Average completed / scope across that window, in percent. */
  completionRate: number;
  /** Average issues completed per cycle. */
  issuesPerCycle: number;
  /** Average estimate points completed per cycle. */
  pointsPerCycle: number;
};

/** Rolling velocity from the last three completed cycles, as Linear computes capacity. */
export function computeVelocity(items: CycleSummary[], window = 3): CycleVelocity {
  const recent = items
    .filter((item) => item.status === "completed")
    .sort((a, b) => (b.cycle.number ?? 0) - (a.cycle.number ?? 0) || String(b.cycle.endsAt ?? "").localeCompare(String(a.cycle.endsAt ?? "")))
    .slice(0, window);
  const sample = recent.length;
  if (sample === 0) return { sample, completionRate: 0, issuesPerCycle: 0, pointsPerCycle: 0 };
  const sum = (pick: (item: CycleSummary) => number) => recent.reduce((total, item) => total + pick(item), 0);
  return {
    sample,
    completionRate: Math.round(sum((item) => item.percent) / sample),
    issuesPerCycle: Math.round((sum((item) => item.done) / sample) * 10) / 10,
    pointsPerCycle: Math.round((sum((item) => item.pointsDone) / sample) * 10) / 10,
  };
}

/** Scope as a share of velocity. Falls back to null when there is no history yet. */
export function capacityOf(item: CycleSummary, velocity: CycleVelocity): number | null {
  if (velocity.sample === 0 || velocity.issuesPerCycle <= 0) return null;
  return Math.round((item.total / velocity.issuesPerCycle) * 100);
}
