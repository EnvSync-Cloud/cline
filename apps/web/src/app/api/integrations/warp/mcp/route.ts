import { getSession } from "@/lib/auth";
import { resolveMcpServerUrl } from "@/lib/mcp-server-url";
import { warpMcpConfig } from "@cline/integrations";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function GET() {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  const config = warpMcpConfig(resolveMcpServerUrl());
  return NextResponse.json({
    instructions: "Warp → Settings → AI → Manage MCP servers. Paste this JSON. Deep links use warp://action/new_tab. Warp has no public issue API.",
    config,
  });
}
