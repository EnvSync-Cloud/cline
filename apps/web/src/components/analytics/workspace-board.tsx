import { DailyBars } from "@cline/ui";
import type { WorkspaceAnalytics } from "@cline/db";
import Link from "next/link";

const HEALTH_LABEL: Record<string, string> = {
  on_track: "On track",
  at_risk: "At risk",
  off_track: "Off track",
  none: "No updates",
};

const HEALTH_ORDER = ["on_track", "at_risk", "off_track", "none"];

function formatDuration(seconds: number) {
  const safe = Math.max(0, Math.round(seconds));
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  if (hours > 0) return `${hours}h ${minutes}m`;
  return `${minutes}m`;
}

function dayLabel(day: string) {
  const [, month, date] = day.split("-");
  if (!month || !date) return day;
  return `${month}/${date}`;
}

export function WorkspaceBoard({ data }: { data: WorkspaceAnalytics }) {
  const tiles = [
    { label: "Issues opened", value: data.issuesOpened, href: "/my-issues", note: `Last ${data.days} days` },
    { label: "Completed", value: data.issuesCompleted, href: "/my-issues", note: `Last ${data.days} days` },
    { label: "Open reviews", value: data.openReviews, href: "/reviews", note: "Open or draft" },
    { label: "Docs edited", value: data.docsEdited, href: "/docs", note: `Last ${data.days} days` },
    { label: "Releases in progress", value: data.releasesInProgress, href: "/releases", note: "Unreleased" },
  ];
  const health = [...data.initiativesByHealth].sort((left, right) => HEALTH_ORDER.indexOf(left.health) - HEALTH_ORDER.indexOf(right.health));
  const peak = Math.max(1, ...data.completedByDay.map((row) => row.count));
  const first = data.completedByDay[0]?.day;
  const last = data.completedByDay[data.completedByDay.length - 1]?.day;

  return (
    <div className="flex flex-col gap-4 p-4">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {tiles.map((tile) => (
          <Link key={tile.label} href={tile.href} className="rounded-lg border border-white/[0.06] bg-surface-base p-3 transition-colors hover:bg-white/[0.03]">
            <p className="text-[12px] text-muted-foreground">{tile.label}</p>
            <p className="mt-1 text-[28px] font-medium leading-none tabular-nums text-foreground">{tile.value}</p>
            <p className="mt-2 text-[12px] text-muted-foreground">{tile.note}</p>
          </Link>
        ))}
        <Link href="/initiatives" className="rounded-lg border border-white/[0.06] bg-surface-base p-3 transition-colors hover:bg-white/[0.03]">
          <p className="text-[12px] text-muted-foreground">Initiatives by health</p>
          {health.length === 0 ? <p className="mt-3 text-[13px] text-muted-foreground">No initiatives yet.</p> : null}
          <ul className="mt-2 flex flex-col gap-1.5">
            {health.map((row) => (
              <li key={row.health} className="flex items-center justify-between gap-3 text-[13px]">
                <span className="truncate text-foreground/90">{HEALTH_LABEL[row.health] ?? row.health}</span>
                <span className="tabular-nums text-muted-foreground">{row.count}</span>
              </li>
            ))}
          </ul>
        </Link>
      </div>

      <div className="grid gap-3 lg:grid-cols-[minmax(0,1.4fr)_minmax(240px,0.8fr)]">
        <section className="rounded-lg border border-white/[0.06] bg-surface-base p-3">
          <div className="mb-2 flex items-baseline justify-between gap-3">
            <h2 className="text-[13px] font-medium text-foreground">Issues completed</h2>
            <p className="text-[12px] text-muted-foreground">
              Peak {peak === 1 && data.issuesCompleted === 0 ? 0 : peak} · last {data.days} days
            </p>
          </div>
          <DailyBars values={data.completedByDay.map((row) => row.count)} />
          {first && last ? (
            <div className="mt-1 flex justify-between text-[11px] text-muted-foreground">
              <span>{dayLabel(first)}</span>
              <span>{dayLabel(last)}</span>
            </div>
          ) : null}
        </section>
        <section className="rounded-lg border border-white/[0.06] bg-surface-base p-3">
          <h2 className="text-[13px] font-medium text-foreground">Time logged</h2>
          <p className="mb-2 text-[12px] text-muted-foreground">Last {data.days} days</p>
          {data.timeByUser.length === 0 ? <p className="py-6 text-[13px] text-muted-foreground">No time logged in this range.</p> : null}
          <ul>
            {data.timeByUser.map((row) => (
              <li key={row.name} className="flex h-9 items-center justify-between gap-3 border-b border-white/[0.06] text-[13px] last:border-b-0">
                <span className="min-w-0 truncate">{row.name}</span>
                <span className="shrink-0 tabular-nums text-muted-foreground">{formatDuration(row.seconds)}</span>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}
