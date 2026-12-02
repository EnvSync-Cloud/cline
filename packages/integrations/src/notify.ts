import { getEnv } from "@cline/config";
import { listDeliveries, listDueDigestUsers, markDelivery, registerDeliveryFlusher, registerDigestRunner } from "@cline/db";
import { decryptSecret, localHour } from "@cline/helpers";
import { sendSlackMessage } from "./slack.js";
import { sendNotificationEmail, smtpConfigured } from "./smtp.js";

function titleOf(payload: unknown): string {
  if (payload && typeof payload === "object" && "title" in payload && typeof (payload as { title: unknown }).title === "string") {
    return (payload as { title: string }).title;
  }
  return "Cline notification";
}

async function deliverRow(row: Awaited<ReturnType<typeof listDeliveries>>[number]): Promise<void> {
  if (!row.notificationId) return;
  if (row.channel === "in_app") {
    await markDelivery(row.id, "sent");
    return;
  }
  const title = titleOf(row.payload);
  try {
    if (row.channel === "email") {
      if (!smtpConfigured() || !row.email) {
        await markDelivery(row.id, "skipped", "SMTP is not configured");
        return;
      }
      await sendNotificationEmail(row.email, title, title);
      await markDelivery(row.id, "sent");
      return;
    }
    if (!row.slackWebhookEnc) {
      await markDelivery(row.id, "skipped", "Slack webhook is not configured");
      return;
    }
    const url = decryptSecret(row.slackWebhookEnc);
    await sendSlackMessage(url, title);
    await markDelivery(row.id, "sent");
  } catch (error) {
    await markDelivery(row.id, "failed", error instanceof Error ? error.message : "Delivery failed");
  }
}

export async function flushNotificationDeliveries(notificationIds?: string[]): Promise<{ sent: number }> {
  if (getEnv().NODE_ENV === "test") return { sent: 0 };
  const rows = await listDeliveries(["pending", "deferred"]);
  const now = Date.now();
  let sent = 0;
  for (const row of rows) {
    if (notificationIds && row.notificationId && !notificationIds.includes(row.notificationId)) continue;
    if (row.status === "deferred" && row.attemptedAt && row.attemptedAt.getTime() > now) continue;
    await deliverRow(row);
    sent += 1;
  }
  return { sent };
}

export async function runNotificationDigest(): Promise<{ emails: number; slack: number }> {
  const now = new Date();
  const due = new Set(
    (await listDueDigestUsers(now))
      .filter((user) => {
        const local = localHour(now, user.tz);
        if (local.hour !== user.hour) return false;
        if (user.digest === "weekly" && local.weekday !== user.weekday) return false;
        return true;
      })
      .map((user) => user.userId),
  );
  const rows = (await listDeliveries(["digest", "pending", "deferred"])).filter((row) => {
    if (row.status === "digest") return row.userId ? due.has(row.userId) : false;
    if (row.status === "deferred" && row.attemptedAt && row.attemptedAt.getTime() > now.getTime()) return false;
    return true;
  });
  const groups = new Map<string, { channel: "email" | "slack"; email: string | null; slack: string | null; ids: string[]; lines: string[] }>();
  for (const row of rows) {
    if (row.channel === "in_app") {
      await markDelivery(row.id, "sent");
      continue;
    }
    if (!row.userId || (row.channel !== "email" && row.channel !== "slack")) continue;
    const key = `${row.userId}:${row.channel}`;
    const group = groups.get(key) ?? { channel: row.channel, email: row.email, slack: row.slackWebhookEnc, ids: [], lines: [] };
    group.ids.push(row.id);
    group.lines.push(`- ${titleOf(row.payload)}`);
    groups.set(key, group);
  }
  let emails = 0;
  let slack = 0;
  for (const group of groups.values()) {
    try {
      if (group.channel === "email") {
        if (!smtpConfigured() || !group.email) {
          for (const id of group.ids) await markDelivery(id, "skipped", "SMTP is not configured");
          continue;
        }
        await sendNotificationEmail(group.email, "Cline digest", group.lines.join("\n"));
        emails += 1;
      } else {
        if (!group.slack) {
          for (const id of group.ids) await markDelivery(id, "skipped", "Slack webhook is not configured");
          continue;
        }
        await sendSlackMessage(decryptSecret(group.slack), group.lines.join("\n"));
        slack += 1;
      }
      for (const id of group.ids) await markDelivery(id, "sent");
    } catch (error) {
      const message = error instanceof Error ? error.message : "Delivery failed";
      for (const id of group.ids) await markDelivery(id, "failed", message);
    }
  }
  return { emails, slack };
}

export function installNotificationDelivery(): void {
  registerDeliveryFlusher(async (ids) => {
    await flushNotificationDeliveries(ids);
  });
  registerDigestRunner(() => runNotificationDigest());
}
