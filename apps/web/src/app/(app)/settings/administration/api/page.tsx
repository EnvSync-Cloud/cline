import { SettingsForbidden } from "@/components/settings/forbidden";
import { SettingsPage, SettingsRow, SettingsSection } from "@/components/settings/settings-card";
import { getSession } from "@/lib/auth";
import { getEnv } from "@cline/config";
import { getWorkspaceSettings, listWebhookDeliveries } from "@cline/db";
import Link from "next/link";

export const dynamic = "force-dynamic";

export default async function ApiSettingsPage() {
  const session = await getSession();
  if (session?.user.role !== "admin") return <SettingsForbidden />;
  const settings = await getWorkspaceSettings();
  const deliveries = await listWebhookDeliveries({ limit: 20 });
  const origin = getEnv().APP_ORIGIN.replace(/\/$/, "");
  return (
    <SettingsPage title="API" description="Public REST API v1. Personal API keys stay on the security page.">
      <SettingsSection title="Endpoint">
        <SettingsRow label="Base URL" description="Authenticate with a personal API key or an OAuth access token.">
          <span className="font-mono text-[12px]">{origin}/api/v1</span>
        </SettingsRow>
        <SettingsRow label="OpenAPI">
          <Link href="/api/v1/openapi.json" className="text-[13px] text-[#a5b4fc] hover:underline">
            {origin}/api/v1/openapi.json
          </Link>
        </SettingsRow>
        <SettingsRow label="Member API keys" description="Change who can create personal keys from administration security.">
          <Link href="/settings/administration/security" className="text-[13px] text-[#a5b4fc] hover:underline">
            {settings.allowMemberApiKeys ? "Members allowed" : "Admins only"}
          </Link>
        </SettingsRow>
      </SettingsSection>
      <SettingsSection title="Recent webhook deliveries">
        {deliveries.length === 0 ? <p className="px-1 text-[13px] text-muted-foreground">No deliveries yet.</p> : null}
        {deliveries.map((delivery) => (
          <SettingsRow key={delivery.id} label={`${delivery.appName} · ${delivery.event}`} description={delivery.lastError ?? delivery.createdAt}>
            <span className="text-[12px] text-muted-foreground">{delivery.status}</span>
          </SettingsRow>
        ))}
      </SettingsSection>
    </SettingsPage>
  );
}
