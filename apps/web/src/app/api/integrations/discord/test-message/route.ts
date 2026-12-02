import { getSession } from "@/lib/auth";
import { getProviderConnection } from "@cline/db";
import { recordAudit, sendDiscordTest } from "@cline/integrations";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function POST() {
  const session = await getSession();
  if (!session || session.user.role !== "admin") return NextResponse.json({ error: "Admin only." }, { status: 403 });
  const row = await getProviderConnection("discord");
  const result = await sendDiscordTest({
    botToken: row?.secrets.botToken,
    webhookUrl: row?.secrets.defaultWebhookUrl || process.env.DISCORD_WEBHOOK_URL,
    channelId: typeof row?.meta.channelId === "string" ? row.meta.channelId : undefined,
  });
  await recordAudit({ actorId: session.user.id, action: "discord.test_message", entityType: "integration", entityId: "discord", metadata: { ok: result.ok } });
  return NextResponse.json(result, { status: result.ok ? 200 : 400 });
}
