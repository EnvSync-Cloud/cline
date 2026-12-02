import { CursorMcpPanel } from "@/components/settings/cursor-mcp-panel";
import { SettingsShell } from "@/components/settings/settings-kit";
import { resolveMcpServerUrl } from "@/lib/mcp-server-url";
import { dcrRegistrationEnabled } from "@cline/config";
import { getProviderStatus } from "@cline/db";
import { probeMcpServer } from "@cline/integrations";

export const dynamic = "force-dynamic";

export default async function CursorMcpPage() {
  const serverUrl = resolveMcpServerUrl();
  const dcrEnabled = dcrRegistrationEnabled();
  const status = await getProviderStatus("cursor_mcp");
  const probe = await probeMcpServer(serverUrl);
  return (
    <SettingsShell title="Cursor MCP" description="Install Cline in Cursor and confirm the MCP server answers initialize." back={{ label: "Integrations", href: "/settings/integrations" }}>
      <CursorMcpPanel serverUrl={serverUrl} dcrEnabled={dcrEnabled} configured={Boolean(status?.connected)} probe={probe} />
    </SettingsShell>
  );
}
