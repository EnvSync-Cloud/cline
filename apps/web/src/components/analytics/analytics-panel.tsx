"use client";

import type { AnalyticsStatus } from "@/lib/analytics/events";
import { DailyBars, cn } from "@cline/ui";
import { useEffect, useMemo, useState } from "react";

function templatesFor(days: number) {
  return [
    {
      name: "Daily active users",
      query: `SELECT toDate(timestamp) AS day, count(DISTINCT person_id) AS users\nFROM events\nWHERE timestamp > now() - INTERVAL ${days} DAY\nGROUP BY day\nORDER BY day`,
    },
    {
      name: "Top events",
      query: `SELECT event, count() AS total\nFROM events\nWHERE timestamp > now() - INTERVAL ${days} DAY\nGROUP BY event\nORDER BY total DESC\nLIMIT 20`,
    },
    {
      name: "Issue activity",
      query: `SELECT event, count() AS total\nFROM events\nWHERE timestamp > now() - INTERVAL ${days} DAY\n  AND event IN ('issue_created', 'issue_updated', 'issue_moved')\nGROUP BY event\nORDER BY total DESC`,
    },
    {
      name: "Pageviews",
      query: `SELECT properties.pathname AS path, count() AS views\nFROM events\nWHERE event = '$pageview'\n  AND timestamp > now() - INTERVAL ${days} DAY\nGROUP BY path\nORDER BY views DESC\nLIMIT 20`,
    },
  ];
}

type TableResult = {
  configured?: boolean;
  columns?: string[];
  types?: string[];
  results?: unknown[][];
  hogql?: string;
  setup?: { missing?: string[] };
  error?: string;
};

function cellText(value: unknown): string {
  if (value == null) return "";
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}

function isNumeric(value: unknown): boolean {
  if (typeof value === "number") return Number.isFinite(value);
  return typeof value === "string" && value.trim() !== "" && /^-?\d+(\.\d+)?$/.test(value.trim());
}

function numericIndex(types: string[], rows: unknown[][]): number {
  const typed = types.findIndex((type) => /int|float|decimal|double|uint|real|numeric|number/i.test(type));
  if (typed >= 0) return typed;
  const width = rows.reduce((max, row) => Math.max(max, row.length), 0);
  for (let index = 0; index < width; index += 1) {
    const values = rows.map((row) => row[index]).filter((value) => value != null && value !== "");
    if (values.length > 0 && values.every(isNumeric)) return index;
  }
  return -1;
}

function compareCells(left: unknown, right: unknown): number {
  if (isNumeric(left) && isNumeric(right)) return Number(left) - Number(right);
  return cellText(left).localeCompare(cellText(right));
}

function csvEscape(value: unknown): string {
  const text = cellText(value);
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function download(filename: string, mime: string, body: string) {
  const blob = new Blob([body], { type: mime });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

function LineChart({ values }: { values: number[] }) {
  const width = 640;
  const height = 160;
  const series = values.length > 0 ? values : [0];
  const max = Math.max(1, ...series);
  const step = series.length > 1 ? width / (series.length - 1) : width;
  const path = series
    .map((value, index) => {
      const x = series.length > 1 ? index * step : width / 2;
      const y = height - (value / max) * (height - 16) - 8;
      return `${index === 0 ? "M" : "L"} ${x.toFixed(2)} ${y.toFixed(2)}`;
    })
    .join(" ");
  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="h-40 w-full text-[#5e6ad2]" role="img" aria-label="Query line chart">
      <path d={path} fill="none" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  );
}

const ghost = "inline-flex h-7 items-center rounded-md border border-white/[0.08] bg-transparent px-2.5 text-[12px] text-foreground hover:bg-white/[0.06] disabled:opacity-40";

async function executeHogql(text: string): Promise<{ table: TableResult | null; error: string | null }> {
  try {
    const response = await fetch("/api/analytics/hogql", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ query: text, limit: 100 }),
    });
    const body = (await response.json().catch(() => null)) as TableResult | null;
    if (!response.ok) return { table: null, error: body?.error || "Query failed." };
    return { table: body, error: null };
  } catch {
    return { table: null, error: "Query failed." };
  }
}

export function AnalyticsPanel({ status, days = 14 }: { status: AnalyticsStatus; days?: number }) {
  const templates = useMemo(() => templatesFor(days), [days]);
  const [query, setQuery] = useState(templates[0]?.query ?? "");
  const [queryOpen, setQueryOpen] = useState(false);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [table, setTable] = useState<TableResult | null>(null);
  const [sort, setSort] = useState<{ index: number; dir: "asc" | "desc" } | null>(null);
  const [chart, setChart] = useState<"bar" | "line">("bar");

  const columns = table?.columns ?? [];
  const rows = table?.results ?? [];
  const numeric = table?.configured ? numericIndex(table.types ?? [], rows) : -1;
  const sorted = useMemo(() => {
    if (!sort) return rows;
    const next = [...rows];
    next.sort((left, right) => compareCells(left[sort.index], right[sort.index]) * (sort.dir === "asc" ? 1 : -1));
    return next;
  }, [rows, sort]);
  const series = numeric >= 0 ? sorted.map((row) => Number(row[numeric]) || 0) : [];

  async function run(text = query) {
    const next = text.trim();
    if (!next || !status.queryConfigured || running) return;
    setRunning(true);
    setError(null);
    const result = await executeHogql(next);
    setSort(null);
    setTable(result.table);
    setError(result.error);
    setRunning(false);
  }

  useEffect(() => {
    if (!status.queryConfigured) return;
    const first = templates[0]?.query ?? "";
    setQuery(first);
    let cancelled = false;
    setRunning(true);
    setError(null);
    void executeHogql(first).then((result) => {
      if (cancelled) return;
      setSort(null);
      setTable(result.table);
      setError(result.error);
      setRunning(false);
    });
    return () => {
      cancelled = true;
    };
  }, [status.queryConfigured, templates]);

  function toggleSort(index: number) {
    setSort((current) => {
      if (!current || current.index !== index) return { index, dir: "asc" };
      return { index, dir: current.dir === "asc" ? "desc" : "asc" };
    });
  }

  return (
    <div className="flex min-h-full flex-col text-[13px]">
      <div className="grid min-h-0 flex-1 gap-4 p-4 lg:grid-cols-[minmax(280px,360px)_minmax(0,1fr)]">
        <div className="flex flex-col gap-3">
        <section className="rounded-lg border border-white/[0.06] bg-surface-base p-3">
          <h2 className="text-[13px] font-medium text-foreground">PostHog</h2>
          <dl className="mt-3 grid grid-cols-[88px_minmax(0,1fr)] gap-y-1 text-[12px]">
            <dt className="text-muted-foreground">Ingest</dt>
            <dd className="truncate font-mono text-foreground/90">{status.host}</dd>
            <dt className="text-muted-foreground">API</dt>
            <dd className="truncate font-mono text-foreground/90">{status.apiHost}</dd>
            <dt className="text-muted-foreground">Project</dt>
            <dd className="truncate font-mono text-foreground/90">{status.projectId ?? "Not set"}</dd>
            <dt className="text-muted-foreground">Capture</dt>
            <dd className="text-foreground/90">{status.clientConfigured ? "Enabled" : "Off"}</dd>
          </dl>
          {status.missing.length > 0 ? <p className="mt-3 font-mono text-[12px] text-muted-foreground">Missing {status.missing.join(", ")}</p> : null}
        </section>

        <div className="flex flex-wrap gap-1.5" role="list" aria-label="Insights">
          {templates.map((template) => {
            const active = query === template.query;
            return (
              <button
                key={template.name}
                type="button"
                onClick={() => {
                  setQuery(template.query);
                  void run(template.query);
                }}
                className={cn("h-7 rounded-full border px-2.5 text-[12px]", active ? "border-white/[0.14] bg-white/[0.08] text-foreground" : "border-white/[0.06] text-muted-foreground hover:text-foreground")}
              >
                {template.name}
              </button>
            );
          })}
          <button type="button" aria-pressed={queryOpen} onClick={() => setQueryOpen((value) => !value)} className={cn("h-7 rounded-full border px-2.5 text-[12px]", queryOpen ? "border-white/[0.14] bg-white/[0.08] text-foreground" : "border-white/[0.06] text-muted-foreground hover:text-foreground")}>
            Query
          </button>
        </div>

        {queryOpen ? (
        <section className="overflow-hidden rounded-lg border border-white/[0.06] bg-surface-base">
          <textarea
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
                event.preventDefault();
                void run();
              }
            }}
            spellCheck={false}
            aria-label="HogQL query"
            className="block min-h-[140px] w-full resize-y bg-transparent px-3 py-2 font-mono text-[12px] leading-5 text-foreground outline-none placeholder:text-muted-foreground"
            placeholder="SELECT event, count() FROM events GROUP BY event"
          />
          <div className="flex items-center justify-between border-t border-white/[0.06] px-2 py-1.5">
            <span className="px-1 text-[12px] text-muted-foreground">Cmd/Ctrl + Enter</span>
            <button type="button" className={ghost} disabled={running || query.trim().length === 0} onClick={() => void run()}>
              {running ? "Running…" : "Run"}
            </button>
          </div>
        </section>
        ) : null}
        </div>

        <div className="flex min-h-[420px] flex-col gap-3 rounded-lg border border-white/[0.06] bg-surface-base p-3">
        {error ? <p className="text-[13px] text-red-300">{error}</p> : null}
        {table && table.configured === false ? <p className="text-[13px] text-muted-foreground">PostHog queries need {table.setup?.missing?.join(", ") || "POSTHOG_PROJECT_ID and POSTHOG_PERSONAL_API_KEY"}.</p> : null}

        {!table && !error && !running ? <p className="m-auto max-w-sm text-center text-[13px] text-muted-foreground">Run a query to chart activity here.</p> : null}
        {running && !table ? <p className="m-auto text-[13px] text-muted-foreground">Running query…</p> : null}
        {table?.configured && columns.length === 0 && rows.length === 0 ? <p className="text-[13px] text-muted-foreground">No rows</p> : null}
        {table?.configured && (columns.length > 0 || rows.length > 0) ? (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[12px] text-muted-foreground">{rows.length} {rows.length === 1 ? "row" : "rows"}</span>
              <div className="flex items-center gap-1.5">
                {numeric >= 0 ? (
                  <div className="flex items-center rounded-full border border-white/[0.06] p-0.5" role="radiogroup" aria-label="Chart">
                    {(["bar", "line"] as const).map((mode) => (
                      <button key={mode} type="button" role="radio" aria-checked={chart === mode} onClick={() => setChart(mode)} className={cn("h-6 rounded-full px-2 text-[12px]", chart === mode ? "bg-white/[0.08] text-foreground" : "text-muted-foreground hover:text-foreground")}>
                        {mode === "bar" ? "Bar" : "Line"}
                      </button>
                    ))}
                  </div>
                ) : null}
                <button type="button" className={ghost} onClick={() => download("hogql.csv", "text/csv", [columns.map(csvEscape).join(","), ...sorted.map((row) => columns.map((_, index) => csvEscape(row[index])).join(","))].join("\n"))}>
                  CSV
                </button>
                <button type="button" className={ghost} onClick={() => download("hogql.json", "application/json", JSON.stringify({ columns, rows: sorted }, null, 2))}>
                  JSON
                </button>
              </div>
            </div>
            {numeric >= 0 ? (
              <div className="rounded-lg border border-white/[0.06] bg-surface-base p-3">
                <p className="mb-2 text-[12px] text-muted-foreground">{columns[numeric] ?? "Value"}</p>
                {chart === "bar" ? <DailyBars values={series} /> : <LineChart values={series} />}
              </div>
            ) : null}
            <div className="overflow-x-auto rounded-lg border border-white/[0.06]">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="border-b border-white/[0.06]">
                    {(columns.length > 0 ? columns : rows[0]?.map((_, index) => `column_${index + 1}`) ?? []).map((column, index) => (
                      <th key={`${column}-${index}`} className="h-8 px-3 text-[12px] font-medium text-muted-foreground">
                        <button type="button" className="inline-flex items-center gap-1 hover:text-foreground" onClick={() => toggleSort(index)}>
                          {column}
                          {sort?.index === index ? <span aria-hidden="true">{sort.dir === "asc" ? "↑" : "↓"}</span> : null}
                        </button>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {sorted.map((row, rowIndex) => (
                    <tr key={rowIndex} className="h-9 border-b border-border/40 last:border-b-0 hover:bg-accent/50">
                      {(columns.length > 0 ? columns : row).map((_, index) => (
                        <td key={index} className="max-w-[280px] truncate px-3 text-[13px]" title={cellText(row[index])}>
                          {cellText(row[index])}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        ) : null}
        </div>
      </div>
    </div>
  );
}
