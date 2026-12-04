import type { AuditEvent } from "@cline/helpers";

/** Bound every Discord webhook POST so a stuck socket cannot pin a request. */
export const DISCORD_FETCH_TIMEOUT_MS = 5_000;

export async function sendProjectEvent(
  webhookUrl: string,
  event: { project: string; kind: string; from?: string | null; to?: string | null; health?: string | null; body?: string | null; url?: string | null },
): Promise<void> {
  if (!webhookUrl) throw new Error("Discord webhook is not configured");
  const status = event.from || event.to ? `${event.from || "—"} → ${event.to || "—"}` : null;
  const response = await fetch(webhookUrl, {
    method: "POST",
    headers: { "content-type": "application/json" },
    signal: AbortSignal.timeout(DISCORD_FETCH_TIMEOUT_MS),
    body: JSON.stringify({
      embeds: [
        {
          title: event.project.slice(0, 200),
          url: event.url || undefined,
          description: (event.body || event.kind).slice(0, 1800),
          fields: [
            ...(status ? [{ name: "Status", value: status.slice(0, 200), inline: true }] : []),
            ...(event.health ? [{ name: "Health", value: event.health.slice(0, 80), inline: true }] : []),
          ],
        },
      ],
    }),
  });
  if (!response.ok) throw new Error(`Discord webhook returned ${response.status}`);
}

export async function sendAuditToDiscord(event: AuditEvent): Promise<void> {
  const url = process.env.DISCORD_WEBHOOK_URL;
  if (!url) return;
  const detail = event.entityId ? ` \`${event.entityId}\`` : "";
  const content = `**${event.action}** ${event.entityType}${detail}`.slice(0, 1800);
  const response = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    signal: AbortSignal.timeout(DISCORD_FETCH_TIMEOUT_MS),
    body: JSON.stringify({ content }),
  });
  if (!response.ok) {
    throw new Error(`Discord webhook returned ${response.status}`);
  }
}
