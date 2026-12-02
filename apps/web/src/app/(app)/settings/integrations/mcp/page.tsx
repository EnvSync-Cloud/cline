import { McpConnectClient } from "@/components/settings/mcp-connect-client";
import { SettingsPage } from "@/components/settings/settings-card";
import { getSession } from "@/lib/auth";
import { resolveMcpServerUrl } from "@/lib/mcp-server-url";
import Link from "next/link";

export const dynamic = "force-dynamic";

export default async function IntegrationsMcpPage() {
  const session = await getSession();
  const serverUrl = resolveMcpServerUrl();
  return (
    <SettingsPage title="MCP" description="Connect Cursor or Claude Desktop to this workspace. Tools run with your permissions.">
      <McpConnectClient serverUrl={serverUrl} />
      {session?.user.role === "admin" ? (
        <p className="px-0.5 text-[12px] text-[#8a8b91]">
          Admins can also{" "}
          <Link href="/settings/administration/mcp" className="text-[#a5b4fc] hover:underline">
            manage workspace MCP connectors
          </Link>
          .
        </p>
      ) : null}
    </SettingsPage>
  );
}
