import { AnalyticsPanel } from "@/components/analytics/analytics-panel";
import { WorkspaceBoard } from "@/components/analytics/workspace-board";
import { Crumb, PillTab, SubHeader, TopBar } from "@/components/linear/chrome";
import type { AnalyticsStatus } from "@/lib/analytics/events";
import { workspaceAnalytics } from "@cline/db";
import Link from "next/link";

export const dynamic = "force-dynamic";

function rangeOf(value: string | undefined) {
  if (value === "7" || value === "30") return Number(value);
  return 14;
}

function href(tab: "workspace" | "product", days: number) {
  const params = new URLSearchParams();
  if (tab === "product") params.set("tab", "product");
  if (days !== 14) params.set("range", String(days));
  const query = params.toString();
  return query ? `/analytics?${query}` : "/analytics";
}

export default async function AnalyticsPage({ searchParams }: { searchParams: Promise<{ tab?: string; range?: string }> }) {
  const params = await searchParams;
  const tab = params.tab === "product" ? "product" : "workspace";
  const days = rangeOf(params.range);
  const { analyticsStatus } = await import("@cline/integrations");
  const status = analyticsStatus();
  const data = tab === "workspace" ? await workspaceAnalytics(days) : null;
  return (
    <section className="flex min-h-full flex-col">
      <TopBar
        actions={
          <span className={`inline-flex h-[22px] items-center rounded-full border px-2 text-[11px] ${status.queryConfigured ? "border-[#4cb782]/30 bg-[#4cb782]/[0.08] text-[#7fd1a6]" : "border-white/[0.08] text-muted-foreground"}`}>
            {status.queryConfigured ? "PostHog connected" : "PostHog not connected"}
          </span>
        }
      >
        <Crumb current>Analytics</Crumb>
      </TopBar>
      <SubHeader
        actions={
          <>
            {([7, 14, 30] as const).map((value) => (
              <PillTab key={value} href={href(tab, value)} active={days === value}>
                {value}d
              </PillTab>
            ))}
          </>
        }
      >
        <PillTab href={href("workspace", days)} active={tab === "workspace"}>
          Workspace
        </PillTab>
        <PillTab href={href("product", days)} active={tab === "product"}>
          Product
        </PillTab>
      </SubHeader>
      {status.clientConfigured ? null : (
        <p className="border-b border-border/70 px-4 py-2 text-[12px] text-muted-foreground">
          Capture is off. Workspace numbers come from Cline.{status.queryConfigured ? " Product queries still read events already stored in PostHog." : " Connect PostHog to chart product usage."}
        </p>
      )}
      {tab === "workspace" && data ? <WorkspaceBoard data={data} /> : status.queryConfigured ? <AnalyticsPanel status={status} days={days} /> : <ProductSetup status={status} />}
    </section>
  );
}

function ProductSetup({ status }: { status: AnalyticsStatus }) {
  return (
    <div className="mx-auto flex w-full max-w-lg flex-col gap-4 px-6 py-10 text-[13px]">
      <div>
        <h2 className="text-[15px] font-medium text-foreground">Connect PostHog</h2>
        <p className="mt-1 text-muted-foreground">Product analytics runs HogQL against your PostHog project. Add the project id and a personal API key. The workspace tab does not need them.</p>
      </div>
      <Link href="/settings/integrations/posthog" className="inline-flex h-8 w-fit items-center rounded-md bg-foreground px-3 text-[13px] font-medium text-background">
        Open PostHog settings
      </Link>
      <dl className="grid grid-cols-[88px_minmax(0,1fr)] gap-y-1 text-[12px]">
        <dt className="text-muted-foreground">Ingest</dt>
        <dd className="truncate font-mono">{status.host}</dd>
        <dt className="text-muted-foreground">API</dt>
        <dd className="truncate font-mono">{status.apiHost}</dd>
        <dt className="text-muted-foreground">Project</dt>
        <dd className="truncate font-mono">{status.projectId ?? "Not set"}</dd>
        <dt className="text-muted-foreground">Capture</dt>
        <dd>{status.clientConfigured ? "Enabled" : "Off"}</dd>
      </dl>
      {status.missing.length > 0 ? <p className="font-mono text-[12px] text-muted-foreground">Missing {status.missing.join(", ")}</p> : null}
    </div>
  );
}
