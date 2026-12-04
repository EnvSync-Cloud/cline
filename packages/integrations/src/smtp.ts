import { getEnv } from "@cline/config";
import type { AuditEvent } from "@cline/helpers";
import nodemailer from "nodemailer";

/** Fail a stuck SMTP handshake instead of blocking the caller on nodemailer's defaults. */
export const SMTP_TIMEOUTS = {
  connectionTimeout: 5_000,
  greetingTimeout: 5_000,
  socketTimeout: 10_000,
} as const;

function transport() {
  const env = getEnv();
  if (!env.SMTP_HOST) return null;
  return nodemailer.createTransport({
    host: env.SMTP_HOST,
    port: env.SMTP_PORT,
    secure: env.SMTP_PORT === 465,
    auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASSWORD } : undefined,
    ...SMTP_TIMEOUTS,
  });
}

export function smtpConfigured(): boolean {
  return Boolean(getEnv().SMTP_HOST);
}

export async function sendInviteEmail(to: string, inviteUrl: string, workspaceName = "Cline"): Promise<void> {
  const env = getEnv();
  const mailer = transport();
  if (!mailer) throw new Error("SMTP is not configured");
  const name = workspaceName.trim() || "Cline";
  await mailer.sendMail({
    from: env.SMTP_FROM,
    to,
    subject: `You're invited to ${name}`,
    text: `You have been invited to ${name}. This link works once:\n\n${inviteUrl}\n`,
  });
}

export async function sendNotificationEmail(to: string, subject: string, text: string): Promise<void> {
  const env = getEnv();
  if (!env.SMTP_HOST) throw new Error("SMTP is not configured");
  const mailer = transport();
  if (!mailer) throw new Error("SMTP is not configured");
  await mailer.sendMail({ from: env.SMTP_FROM, to, subject: subject.slice(0, 180), text });
}

export async function sendAuditEmail(event: AuditEvent): Promise<void> {
  const env = getEnv();
  if (!env.AUDIT_EMAIL_TO || !env.SMTP_HOST) return;
  const mailer = transport();
  if (!mailer) return;
  const lines = [
    `Action: ${event.action}`,
    `Entity: ${event.entityType}${event.entityId ? ` ${event.entityId}` : ""}`,
    `Actor: ${event.actorId ?? "system"}`,
    "",
    JSON.stringify(event.metadata, null, 2),
  ];
  await mailer.sendMail({
    from: env.SMTP_FROM,
    to: env.AUDIT_EMAIL_TO,
    subject: `[cline] ${event.action} ${event.entityType}`.slice(0, 180),
    text: lines.join("\n"),
  });
}
