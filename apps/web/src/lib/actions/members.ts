"use server";

import { getEnv, INVITE_TTL_SECONDS } from "@cline/config";
import { createInviteRecord, getWorkspaceSettings, listOpenInvites, removeMember, replaceInviteToken, revokeInvite, setMemberRole, suspendMember, unsuspendMember } from "@cline/db";
import { generateInviteToken } from "@cline/helpers";
import { sendInviteEmail, smtpConfigured } from "@cline/integrations";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { audit, requireAdmin } from "../action-context";

function refresh() {
  revalidatePath("/settings/administration/members");
  revalidatePath("/settings/administration/permissions");
}

async function mailInvite(email: string, token: string) {
  const env = getEnv();
  const settings = await getWorkspaceSettings();
  const inviteUrl = `${env.APP_ORIGIN}/api/auth/invite?token=${encodeURIComponent(token)}`;
  let emailed = false;
  if (smtpConfigured()) {
    await sendInviteEmail(email, inviteUrl, settings.name);
    emailed = true;
  } else if (env.NODE_ENV === "production") {
    throw new Error("SMTP is not configured");
  }
  return { emailed, inviteUrl: emailed ? undefined : inviteUrl };
}

export async function inviteMembersAction(input: { emails: string; role: "admin" | "member"; teamIds: string[] }) {
  const admin = await requireAdmin();
  const parsed = z
    .object({
      emails: z.string().min(1),
      role: z.enum(["admin", "member"]),
      teamIds: z.array(z.string().uuid()),
    })
    .parse(input);
  const emails = [...new Set(parsed.emails.split(/[\s,;]+/).map((email) => email.trim().toLowerCase()).filter(Boolean))];
  const sent: { email: string; emailed: boolean; inviteUrl?: string }[] = [];
  const failed: { email: string; error: string }[] = [];
  for (const email of emails) {
    if (!z.string().email().safeParse(email).success) {
      failed.push({ email, error: "Enter a valid email." });
      continue;
    }
    try {
      const token = generateInviteToken();
      await createInviteRecord({
        email,
        rawToken: token,
        invitedBy: admin.id,
        expiresAt: new Date(Date.now() + INVITE_TTL_SECONDS * 1000),
        role: parsed.role,
        teamIds: parsed.teamIds,
      });
      const delivery = await mailInvite(email, token);
      await audit("invite.created", "invite", email, { role: parsed.role, emailed: delivery.emailed });
      sent.push({ email, ...delivery });
    } catch (error) {
      failed.push({ email, error: error instanceof Error ? error.message : "Could not invite" });
    }
  }
  refresh();
  return { sent, failed };
}

export async function setMemberRoleAction(userId: string, role: "admin" | "member") {
  const admin = await requireAdmin();
  const id = z.string().uuid().parse(userId);
  const next = z.enum(["admin", "member"]).parse(role);
  await setMemberRole(admin.id, id, next);
  await audit("member.role_changed", "user", id, { role: next });
  refresh();
}

export async function suspendMemberAction(userId: string, reason: string) {
  const admin = await requireAdmin();
  const id = z.string().uuid().parse(userId);
  await suspendMember(admin.id, id, reason);
  await audit("member.suspended", "user", id, { reason: reason.trim() });
  refresh();
}

export async function unsuspendMemberAction(userId: string) {
  await requireAdmin();
  const id = z.string().uuid().parse(userId);
  await unsuspendMember(id);
  await audit("member.unsuspended", "user", id);
  refresh();
}

export async function removeMemberAction(userId: string) {
  const admin = await requireAdmin();
  const id = z.string().uuid().parse(userId);
  await removeMember(admin.id, id);
  await audit("member.removed", "user", id);
  refresh();
}

export async function revokeInviteAction(inviteId: string) {
  await requireAdmin();
  const id = z.string().uuid().parse(inviteId);
  const invite = await revokeInvite(id);
  if (!invite) throw new Error("That invite is already used or revoked.");
  await audit("invite.revoked", "invite", invite.email);
  refresh();
}

export async function resendInviteAction(inviteId: string) {
  await requireAdmin();
  const id = z.string().uuid().parse(inviteId);
  const pending = await listOpenInvites();
  const invite = pending.find((row) => row.id === id);
  if (!invite || invite.revokedAt) throw new Error("That invite is no longer open.");
  const token = generateInviteToken();
  const replaced = await replaceInviteToken(id, token, new Date(Date.now() + INVITE_TTL_SECONDS * 1000));
  if (!replaced) throw new Error("That invite is no longer open.");
  const delivery = await mailInvite(invite.email, token);
  await audit("invite.created", "invite", invite.email, { resent: true, emailed: delivery.emailed });
  refresh();
  return delivery;
}
