"use client";

import { settingsButtonClass } from "@/components/settings/settings-card";
import { useEffect, useState } from "react";

type Span = { traceId: string; spanId: string; service: string; operation: string; startMs: number; durationMs: number };

function when(ms: number): string {
  if (!ms) return "";
  const date = new Date(ms);
  if (Number.isNaN(date.getTime())) return "";
  const delta = Date.now() - date.getTime();
  if (delta >= 0 && delta < 60_000) return "just now";
  if (delta >= 0 && delta < 3_600_000) return `${Math.floor(delta / 60_000)}m ago`;
  if (delta >= 0 && delta < 86_400_000) return `${Math.floor(delta / 3_600_000)}h ago`;
  return date.toISOString().slice(0, 16).replace("T", " ");
}

export function OtelResults() {
  const [service, setService] = useState("");
  const [services, setServices] = useState<string[]>([]);
  const [spans, setSpans] = useState<Span[]>([]);
  const [error, setError] = useState("");
  const [flavor, setFlavor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    const params = new URLSearchParams({ limit: "20" });
    if (service) params.set("service", service);
    void fetch(`/api/integrations/otel/query?${params.toString()}`)
      .then(async (response) => {
        const body = (await response.json()) as { services?: string[]; spans?: Span[]; error?: string | null; flavor?: string | null; configured?: boolean };
        if (!response.ok) throw new Error(body.error || "Trace query failed");
        if (cancelled) return;
        setServices(body.services ?? []);
        setSpans(body.spans ?? []);
        setFlavor(body.flavor ?? null);
        setError(body.configured === false ? "" : body.error || "");
      })
      .catch((caught: unknown) => {
        if (!cancelled) setError(caught instanceof Error ? caught.message : "Trace query failed");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [service]);

  return (
    <div className="flex flex-col gap-4">
      <div>
        <div className="mb-2 flex items-center justify-between px-0.5">
          <h2 className="text-[13px] font-medium text-foreground">Services</h2>
          {flavor ? <span className="text-[12px] text-muted-foreground">{flavor}</span> : null}
        </div>
        <div className="rounded-[8px] border border-line bg-surface-raised px-4 py-3">
          {loading && services.length === 0 ? <p className="text-[13px] text-muted-foreground">Loading services…</p> : null}
          {!loading && services.length === 0 ? <p className="text-[13px] text-muted-foreground">No services returned.</p> : null}
          <div className="flex flex-wrap gap-1.5">
            {service ? (
              <button type="button" className={settingsButtonClass} onClick={() => setService("")}>
                All services
              </button>
            ) : null}
            {services.map((name) => (
              <button key={name} type="button" className={name === service ? settingsButtonClass : "inline-flex h-[26px] items-center rounded-full border border-white/[0.06] bg-surface-raised px-2.5 text-[12px] text-ink hover:bg-surface-hover"} onClick={() => setService(name)}>
                {name}
              </button>
            ))}
          </div>
        </div>
      </div>
      <div>
        <div className="mb-2 flex items-center justify-between px-0.5">
          <h2 className="text-[13px] font-medium text-foreground">Recent traces</h2>
          <span className="text-[12px] text-muted-foreground">{loading ? "Loading…" : `${spans.length} spans`}</span>
        </div>
        <div className="overflow-hidden rounded-[8px] border border-line bg-surface-raised">
          {error ? <p className="px-4 py-3 text-[13px] text-red-300">{error}</p> : null}
          <table className="w-full text-left text-[13px]">
            <thead className="sticky top-0 bg-surface-raised text-[12px] text-muted-foreground">
              <tr>
                <th className="px-4 py-2 font-medium">Service</th>
                <th className="px-4 py-2 font-medium">Operation</th>
                <th className="px-4 py-2 font-medium">When</th>
                <th className="px-4 py-2 font-medium">Duration</th>
              </tr>
            </thead>
            <tbody>
              {spans.length === 0 ? (
                <tr><td className="px-4 py-8 text-center text-muted-foreground" colSpan={4}>{loading ? "Loading traces…" : "No recent spans for this filter."}</td></tr>
              ) : spans.map((span) => {
                const max = Math.max(1, ...spans.map((item) => item.durationMs || 0));
                const width = span.durationMs ? Math.max(6, Math.round((span.durationMs / max) * 100)) : 0;
                return (
                  <tr key={`${span.traceId}-${span.spanId}`} className="border-t border-line hover:bg-white/[0.03]">
                    <td className="px-4 py-2 text-foreground/90">{span.service || "—"}</td>
                    <td className="max-w-[280px] truncate px-4 py-2 font-mono text-[12px]" title={span.operation}>{span.operation}</td>
                    <td className="whitespace-nowrap px-4 py-2 text-muted-foreground">{when(span.startMs)}</td>
                    <td className="px-4 py-2">
                      <div className="flex items-center gap-2">
                        <span className="h-1.5 w-24 overflow-hidden rounded-full bg-white/[0.06]">
                          <span className="block h-full rounded-full bg-[#8b96f0]" style={{ width: `${width}%` }} />
                        </span>
                        <span className="w-14 text-right tabular-nums text-muted-foreground">{span.durationMs ? `${span.durationMs} ms` : "—"}</span>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
