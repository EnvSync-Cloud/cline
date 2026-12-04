import { saveOtelAction } from "@/lib/actions/otel";
import { OtelResults } from "@/components/settings/otel-results";
import { SettingsForbidden } from "@/components/settings/forbidden";
import { SettingsPage, SettingsSection, settingsButtonClass, settingsInputClass, settingsPrimaryButtonClass } from "@/components/settings/settings-card";
import { getAccountSession } from "@/lib/auth";
import { otelStatus } from "@cline/integrations";
import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

function one(value: string | string[] | undefined): string {
  return Array.isArray(value) ? value[0] ?? "" : value ?? "";
}

export default async function OpenTelemetryPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const session = await getAccountSession();
  if (session?.user.status && session.user.status !== "active") redirect("/suspended");
  if (session?.user.role !== "admin") return <SettingsForbidden />;
  const params = await searchParams;
  const status = await otelStatus().catch(() => ({ configured: false, baseUrl: "", hasAuth: false }));
  return (
    <SettingsPage className="max-w-[1080px]" title="OpenTelemetry" description="Query a Jaeger, Tempo, SigNoz, or ClickStack HTTP API. For ClickStack, use the UI origin and a personal API key. The auth header is stored encrypted and is never shown again.">
      {one(params.error) ? <p className="text-[13px] text-red-300">{one(params.error)}</p> : null}
      {one(params.saved) ? <p className="text-[13px] text-muted-foreground">Trace backend saved.</p> : null}
      {!status.configured ? (
        <SettingsSection title="Not configured" description="Add a base URL to inspect services and recent spans from this workspace.">
          <p className="px-4 py-3 text-[13px] text-muted-foreground">No trace query backend is connected.</p>
        </SettingsSection>
      ) : null}
      <SettingsSection title="Query backend" description="Use the API root, for example http://localhost:16686 or your ClickStack URL. Private hosts follow ALLOW_PRIVATE_MCP_HOSTS.">
        <form action={saveOtelAction} className="flex flex-col gap-3 px-4 py-3">
          <label className="text-[12px] text-muted-foreground">
            Base URL
            <input className={`${settingsInputClass} mt-1 block w-full`} name="baseUrl" defaultValue={status.baseUrl} placeholder="https://obs.example or https://tempo.example" autoComplete="off" />
          </label>
          <label className="text-[12px] text-muted-foreground">
            Auth header
            <input className={`${settingsInputClass} mt-1 block w-full`} name="authHeader" type="password" placeholder={status.hasAuth ? "Saved. Leave blank to keep it." : "Bearer … or X-Scope-OrgID: value"} autoComplete="off" />
          </label>
          {status.hasAuth ? (
            <label className="flex items-center gap-2 text-[13px] text-foreground">
              <input type="checkbox" name="clearAuth" />
              Remove the saved auth header
            </label>
          ) : null}
          <div className="flex gap-2">
            <button className={settingsPrimaryButtonClass} type="submit">Save</button>
            {status.configured ? (
              <button className={settingsButtonClass} type="submit" name="intent" value="disconnect">
                Disconnect
              </button>
            ) : null}
          </div>
        </form>
      </SettingsSection>
      {status.configured ? <OtelResults /> : null}
    </SettingsPage>
  );
}
