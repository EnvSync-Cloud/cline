import { McpAdminPanel } from "@/components/settings/mcp-admin-panel";
import { McpConnectClient } from "@/components/settings/mcp-connect-client";
import { SettingsPage } from "@/components/settings/settings-card";
import { resolveMcpServerUrl } from "@/lib/mcp-server-url";

export const dynamic = "force-dynamic";

export default function AdministrationMcpPage() {
  const serverUrl = resolveMcpServerUrl();
  return (
    <SettingsPage title="MCP connectors" description="Connect an AI client to this workspace, or add outbound MCP servers so agents can use their tools.">
      <McpConnectClient serverUrl={serverUrl} />
      <McpAdminPanel />
    </SettingsPage>
  );
}
