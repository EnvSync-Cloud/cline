import { McpAdminPanel } from "@/components/settings/mcp-admin-panel";
import { McpConnectHint } from "@/components/settings/mcp-connect-client";
import { SettingsPage } from "@/components/settings/settings-card";

export const dynamic = "force-dynamic";

export default function AdministrationMcpPage() {
  return (
    <SettingsPage title="MCP connectors" description="Add outbound MCP servers so agents can use their tools. To connect Cursor or Claude Desktop, use the setup page.">
      <McpConnectHint />
      <McpAdminPanel />
    </SettingsPage>
  );
}
