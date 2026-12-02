const LABEL: Record<string, string> = { on_track: "On track", at_risk: "At risk", off_track: "Off track", none: "No updates" };
const COLOR: Record<string, string> = { on_track: "text-emerald-400", at_risk: "text-amber-300", off_track: "text-red-400", none: "text-muted-foreground" };

export function HealthBadge({ health }: { health: string }) {
  return <span className={COLOR[health] ?? "text-muted-foreground"}>{LABEL[health] ?? health}</span>;
}
