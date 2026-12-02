"use server";

import { getEnv } from "@cline/config";
import { createInviteLink, revokeInviteLink, rotateInviteLink } from "@cline/db";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { audit, requireAdmin } from "../action-context";

function refresh() {
  revalidatePath("/settings/administration/members");
}

export async function createInviteLinkAction(input: { label: string; role: "admin" | "member"; teamIds: string[]; maxUses: number | null; expiresInDays: number | null }) {
  const admin = await requireAdmin();
  const parsed = z
    .object({
      label: z.string().trim().max(80),
      role: z.enum(["admin", "member"]),
      teamIds: z.array(z.string().uuid()),
      maxUses: z.number().int().positive().nullable(),
      expiresInDays: z.number().int().positive().max(365).nullable(),
    })
    .parse(input);
  const created = await createInviteLink({
    label: parsed.label,
    role: parsed.role,
    teamIds: parsed.teamIds,
    maxUses: parsed.maxUses,
    expiresAt: parsed.expiresInDays ? new Date(Date.now() + parsed.expiresInDays * 86400000) : null,
    createdBy: admin.id,
  });
  await audit("invite_link.created", "invite_link", created.link.id, { label: created.link.label });
  refresh();
  const origin = getEnv().APP_ORIGIN.replace(/\/$/, "");
  return { id: created.link.id, url: `${origin}/join/${created.token}` };
}

export async function copyInviteLinkAction(id: string) {
  await requireAdmin();
  const linkId = z.string().uuid().parse(id);
  const rotated = await rotateInviteLink(linkId);
  await audit("invite_link.created", "invite_link", linkId, { rotated: true });
  refresh();
  const origin = getEnv().APP_ORIGIN.replace(/\/$/, "");
  return { url: `${origin}/join/${rotated.token}` };
}

export async function revokeInviteLinkAction(id: string) {
  await requireAdmin();
  const linkId = z.string().uuid().parse(id);
  await revokeInviteLink(linkId);
  await audit("invite_link.revoked", "invite_link", linkId);
  refresh();
}
