import type { AuditEvent } from "@cline/helpers";

export async function sendAuditToDiscord(event: AuditEvent): Promise<void> {
  const url = process.env.DISCORD_WEBHOOK_URL;
  if (!url) return;
  const detail = event.entityId ? ` \`${event.entityId}\`` : "";
  const content = `**${event.action}** ${event.entityType}${detail}`.slice(0, 1800);
  const response = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ content }),
  });
  if (!response.ok) {
    throw new Error(`Discord webhook returned ${response.status}`);
  }
}
