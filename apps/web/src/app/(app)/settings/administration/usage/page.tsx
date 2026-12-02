import { setUsageLimitAction } from "@/lib/actions/usage";
import { SettingsPage, SettingsSection, SettingsSelect, settingsButtonClass, settingsInputClass, settingsPrimaryButtonClass } from "@/components/settings/settings-card";
import { USAGE_METRICS } from "@cline/config";
import { isUsageMetric, loadUsageDashboard } from "@cline/db";
import { DailyBars } from "@cline/ui";
import Link from "next/link";

export const dynamic = "force-dynamic";

function one(value: string | string[] | undefined): string {
  return Array.isArray(value) ? value[0] ?? "" : value ?? "";
}

function formatBytes(value: number): string {
  if (value < 1024) return `${value} B`;
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`;
  if (value < 1024 * 1024 * 1024) return `${(value / (1024 * 1024)).toFixed(1)} MB`;
  return `${(value / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function formatValue(metric: string, value: number): string {
  if (metric === "storage_bytes") return formatBytes(value);
  return value.toLocaleString();
}

function hours(seconds: number): string {
  return `${(seconds / 3600).toFixed(1)}h`;
}

export default async function UsageSettingsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams;
  const from = one(params.from);
  const to = one(params.to);
  const metricParam = one(params.metric);
  const sortParam = one(params.sort);
  const user = one(params.user);
  const metric = isUsageMetric(metricParam) ? metricParam : "api_calls";
  const sort = isUsageMetric(sortParam) ? sortParam : metric;
  const timeUserSort = one(params.tu) === "label" ? "label" : "seconds";
  const timeUserDir = one(params.tud) === "asc" ? "asc" : "desc";
  const timeProjectSort = one(params.tp) === "label" ? "label" : "seconds";
  const timeProjectDir = one(params.tpd) === "asc" ? "asc" : "desc";
  const data = await loadUsageDashboard({ from: from || undefined, to: to || undefined, metric, userId: user || null });
  const rows = [...data.users].sort((left, right) => (right.values[sort] ?? 0) - (left.values[sort] ?? 0));
  const focus = rows.find((row) => row.userId === data.userId);
  const query = (extra: Record<string, string>) => {
    const next = new URLSearchParams({
      from: data.from,
      to: data.to,
      metric,
      sort,
      tu: timeUserSort,
      tud: timeUserDir,
      tp: timeProjectSort,
      tpd: timeProjectDir,
      ...extra,
    });
    return `/settings/administration/usage?${next.toString()}`;
  };
  const sortTime = (rows: { id: string; label: string; seconds: number }[], column: "label" | "seconds", dir: "asc" | "desc") =>
    [...rows].sort((left, right) => {
      const factor = dir === "asc" ? 1 : -1;
      if (column === "label") return left.label.localeCompare(right.label) * factor;
      return (left.seconds - right.seconds) * factor;
    });
  const timeUsers = sortTime(data.timeByUser, timeUserSort, timeUserDir);
  const timeProjects = sortTime(data.timeByProject, timeProjectSort, timeProjectDir);
  const timeLink = (kind: "user" | "project", column: "label" | "seconds") => {
    const current = kind === "user" ? timeUserSort : timeProjectSort;
    const dir = kind === "user" ? timeUserDir : timeProjectDir;
    const nextDir = current === column && dir === "desc" ? "asc" : "desc";
    const mark = current === column ? (dir === "desc" ? "↓ " : "↑ ") : "";
    const key = kind === "user" ? "tu" : "tp";
    const dirKey = kind === "user" ? "tud" : "tpd";
    return { href: query({ [key]: column, [dirKey]: nextDir }), label: `${mark}${column === "label" ? "Name" : "Hours"}` };
  };
  const cards = [
    ["storage_bytes", "Storage"],
    ["api_calls", "API calls"],
    ["issues_created", "Issues"],
    ["documents_created", "Documents"],
    ["comments_created", "Comments"],
    ["logins", "Logins"],
  ] as const;

  return (
    <SettingsPage className="max-w-[920px]" title="Usage & limits" description="Daily workspace activity, storage, and logged time.">
      {one(params.error) ? <p className="text-[13px] text-red-300">{one(params.error)}</p> : null}
      {one(params.saved) ? <p className="text-[13px] text-muted-foreground">Limit saved.</p> : null}
      <form className="flex flex-wrap items-end gap-2" action="/settings/administration/usage">
        <label className="text-[12px] text-muted-foreground">
          From
          <input className={`${settingsInputClass} mt-1 block`} type="date" name="from" defaultValue={data.from} />
        </label>
        <label className="text-[12px] text-muted-foreground">
          To
          <input className={`${settingsInputClass} mt-1 block`} type="date" name="to" defaultValue={data.to} />
        </label>
        <label className="text-[12px] text-muted-foreground">
          Metric
          <SettingsSelect name="metric" defaultValue={metric} className="mt-1">
            {USAGE_METRICS.map((item) => (
              <option key={item} value={item}>{item}</option>
            ))}
          </SettingsSelect>
        </label>
        {user ? <input type="hidden" name="user" value={user} /> : null}
        <button className={settingsButtonClass} type="submit">Apply</button>
      </form>
      {data.warnings.length > 0 ? (
        <SettingsSection title="Limit warnings" tone="danger">
          {data.warnings.map((warning) => (
            <p key={`${warning.metric}-${warning.level}`} className="px-4 py-2.5 text-[13px] text-red-200">
              {warning.metric} is {formatValue(warning.metric, warning.value)} and reached the {warning.level} limit of {formatValue(warning.metric, warning.limit)}.
            </p>
          ))}
        </SettingsSection>
      ) : null}
      <div className="grid grid-cols-2 gap-px overflow-hidden rounded-[8px] border border-[#24252a] bg-[#24252a] md:grid-cols-3">
        {cards.map(([key, label]) => (
          <Link key={key} href={query({ metric: key, sort: key })} className="bg-[#17181b] px-4 py-3 hover:bg-[#1c1d21]">
            <div className="text-[12px] text-muted-foreground">{label}</div>
            <div className="mt-1 text-[18px] font-medium text-foreground">{formatValue(key, data.totals[key] ?? 0)}</div>
          </Link>
        ))}
      </div>
      <SettingsSection title={focus ? `${focus.name} · ${metric}` : metric} description={`${data.from} to ${data.to}`}>
        <div className="px-4 py-4">
          <DailyBars values={data.series.map((point) => point.value)} />
        </div>
      </SettingsSection>
      <SettingsSection title="Per user" description="Sort by a metric. Open a person for that day's series.">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-[13px]">
            <thead className="text-[12px] text-muted-foreground">
              <tr>
                <th className="px-4 py-2 font-medium">User</th>
                {USAGE_METRICS.map((item) => (
                  <th key={item} className="px-2 py-2 font-medium">
                    <Link href={query({ sort: item, metric: item, ...(user ? { user } : {}) })}>{item === sort ? `↓ ${item}` : item}</Link>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 ? (
                <tr><td className="px-4 py-3 text-muted-foreground" colSpan={USAGE_METRICS.length + 1}>No per-user activity in this range.</td></tr>
              ) : rows.map((row) => (
                <tr key={row.userId} className="border-t border-[#24252a]">
                  <td className="px-4 py-2">
                    <Link href={query({ user: row.userId })} className="text-[#8b93e8]">{row.name}</Link>
                    <div className="text-[12px] text-muted-foreground">{row.email}</div>
                  </td>
                  {USAGE_METRICS.map((item) => (
                    <td key={item} className="px-2 py-2 tabular-nums">{formatValue(item, row.values[item] ?? 0)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </SettingsSection>
      <SettingsSection title="Logged time by user" description="Issue time entries in this date range. Sort by name or hours.">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-[13px]">
            <thead className="text-[12px] text-muted-foreground">
              <tr>
                <th className="px-4 py-2 font-medium"><Link href={timeLink("user", "label").href}>{timeLink("user", "label").label}</Link></th>
                <th className="px-4 py-2 text-right font-medium"><Link href={timeLink("user", "seconds").href}>{timeLink("user", "seconds").label}</Link></th>
              </tr>
            </thead>
            <tbody>
              {timeUsers.length === 0 ? (
                <tr><td className="px-4 py-3 text-muted-foreground" colSpan={2}>No time logged in this range.</td></tr>
              ) : timeUsers.map((row) => (
                <tr key={row.id} className="border-t border-[#24252a]">
                  <td className="px-4 py-2">{row.label}</td>
                  <td className="px-4 py-2 text-right tabular-nums">{hours(row.seconds)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </SettingsSection>
      <SettingsSection title="Logged time by project" description="Primary project for each timed issue, in this date range.">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-[13px]">
            <thead className="text-[12px] text-muted-foreground">
              <tr>
                <th className="px-4 py-2 font-medium"><Link href={timeLink("project", "label").href}>{timeLink("project", "label").label}</Link></th>
                <th className="px-4 py-2 text-right font-medium"><Link href={timeLink("project", "seconds").href}>{timeLink("project", "seconds").label}</Link></th>
              </tr>
            </thead>
            <tbody>
              {timeProjects.length === 0 ? (
                <tr><td className="px-4 py-3 text-muted-foreground" colSpan={2}>No project time in this range.</td></tr>
              ) : timeProjects.map((row) => (
                <tr key={row.id} className="border-t border-[#24252a]">
                  <td className="px-4 py-2">{row.label}</td>
                  <td className="px-4 py-2 text-right tabular-nums">{hours(row.seconds)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </SettingsSection>
      <SettingsSection title="Limits" description="Empty leaves a limit unset. Hard cannot be below soft.">
        <form action={setUsageLimitAction} className="flex flex-wrap items-end gap-2 px-4 py-3">
          <SettingsSelect name="metric" defaultValue="storage_bytes">
            {USAGE_METRICS.map((item) => <option key={item} value={item}>{item}</option>)}
          </SettingsSelect>
          <input className={settingsInputClass} name="soft" inputMode="numeric" placeholder="Soft" aria-label="Soft limit" />
          <input className={settingsInputClass} name="hard" inputMode="numeric" placeholder="Hard" aria-label="Hard limit" />
          <button className={settingsPrimaryButtonClass} type="submit">Save limit</button>
        </form>
        {data.limits.map((limit) => (
          <p key={limit.metric} className="px-4 py-2 text-[12px] text-muted-foreground">
            {limit.metric}: soft {limit.softLimit ?? "—"} · hard {limit.hardLimit ?? "—"}
          </p>
        ))}
      </SettingsSection>
    </SettingsPage>
  );
}
