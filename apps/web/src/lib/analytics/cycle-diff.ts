import { captureServerEvent } from "./server";

export type CycleSnap = { id: string; name: string; status: string; teamId: string | null };

type CycleEvent = { name: "cycle_created" | "cycle_started" | "cycle_completed"; props: { cycleId: string; name: string; teamId: string | null; status: string } };

export function diffCycles(before: CycleSnap[], after: CycleSnap[]): CycleEvent[] {
  const previous = new Map(before.map((cycle) => [cycle.id, cycle]));
  const events: CycleEvent[] = [];
  for (const cycle of after) {
    const props = { cycleId: cycle.id, name: cycle.name, teamId: cycle.teamId, status: cycle.status };
    const old = previous.get(cycle.id);
    if (!old) {
      events.push({ name: "cycle_created", props });
      if (cycle.status === "active") events.push({ name: "cycle_started", props });
      if (cycle.status === "completed") events.push({ name: "cycle_completed", props });
      continue;
    }
    if (old.status !== cycle.status && cycle.status === "active") events.push({ name: "cycle_started", props });
    if (old.status !== cycle.status && cycle.status === "completed") events.push({ name: "cycle_completed", props });
  }
  return events;
}

export function captureCycleDiff(distinctId: string, before: CycleSnap[], after: CycleSnap[]): void {
  for (const event of diffCycles(before, after)) captureServerEvent(distinctId, event.name, event.props);
}
