import type { MemberRole } from "@cline/config";
import { hashToken } from "@cline/helpers";
import { randomBytes } from "node:crypto";
import { and, desc, eq, isNull, sql } from "drizzle-orm";
import { getDb } from "../client.js";
import { inviteLinkRedemptions, inviteLinks } from "../schema/auth.js";
import { assertEmailDomainAllowed } from "./settings.js";

export type InviteLinkRecord = {
  id: string;
  label: string;
  role: MemberRole;
  teamIds: string[];
  maxUses: number | null;
  useCount: number;
  expiresAt: string | null;
  revokedAt: string | null;
  createdAt: string;
};

function iso(value: Date | null): string | null {
  return value ? value.toISOString() : null;
}

function toRecord(row: typeof inviteLinks.$inferSelect): InviteLinkRecord {
  return {
    id: row.id,
    label: row.label,
    role: row.role,
    teamIds: row.teamIds ?? [],
    maxUses: row.maxUses,
    useCount: row.useCount,
    expiresAt: iso(row.expiresAt),
    revokedAt: iso(row.revokedAt),
    createdAt: row.createdAt.toISOString(),
  };
}

export function generateInviteLinkToken(): string {
  return `cln_inv_${randomBytes(24).toString("base64url")}`;
}

function linkOpen(row: { revokedAt: Date | null; expiresAt: Date | null; useCount: number; maxUses: number | null }, now = new Date()): boolean {
  if (row.revokedAt) return false;
  if (row.expiresAt && row.expiresAt.getTime() <= now.getTime()) return false;
  if (row.maxUses != null && row.useCount >= row.maxUses) return false;
  return true;
}

export async function createInviteLink(input: {
  label?: string;
  role?: MemberRole;
  teamIds?: string[];
  maxUses?: number | null;
  expiresAt?: Date | null;
  createdBy: string | null;
}): Promise<{ link: InviteLinkRecord; token: string }> {
  const token = generateInviteLinkToken();
  const maxUses = input.maxUses ?? null;
  if (maxUses != null && (!Number.isInteger(maxUses) || maxUses < 1)) throw new Error("Max uses must be a positive number.");
  const [row] = await getDb()
    .insert(inviteLinks)
    .values({
      tokenHash: hashToken(token),
      label: input.label?.trim() || "Invite link",
      role: input.role ?? "member",
      teamIds: input.teamIds ?? [],
      maxUses,
      expiresAt: input.expiresAt ?? null,
      createdBy: input.createdBy,
    })
    .returning();
  if (!row) throw new Error("Failed to create the invite link");
  return { link: toRecord(row), token };
}

export async function listInviteLinks(): Promise<InviteLinkRecord[]> {
  const rows = await getDb().select().from(inviteLinks).orderBy(desc(inviteLinks.createdAt));
  return rows.map(toRecord);
}

export async function revokeInviteLink(id: string): Promise<void> {
  const rows = await getDb().update(inviteLinks).set({ revokedAt: new Date() }).where(and(eq(inviteLinks.id, id), isNull(inviteLinks.revokedAt))).returning();
  if (!rows[0]) {
    const [existing] = await getDb().select({ id: inviteLinks.id }).from(inviteLinks).where(eq(inviteLinks.id, id)).limit(1);
    if (!existing) throw new Error("Invite link not found.");
  }
}

/** Replaces the stored hash. The previous URL stops working. The raw token is returned once. */
export async function rotateInviteLink(id: string): Promise<{ link: InviteLinkRecord; token: string }> {
  const [current] = await getDb().select().from(inviteLinks).where(eq(inviteLinks.id, id)).limit(1);
  if (!current) throw new Error("Invite link not found.");
  if (current.revokedAt) throw new Error("Revoked links cannot be copied. Create a new link.");
  const token = generateInviteLinkToken();
  const [row] = await getDb().update(inviteLinks).set({ tokenHash: hashToken(token) }).where(eq(inviteLinks.id, id)).returning();
  if (!row) throw new Error("Invite link not found.");
  return { link: toRecord(row), token };
}

export async function previewInviteLink(rawToken: string): Promise<{ ok: true; role: MemberRole; teamIds: string[] } | { ok: false }> {
  const [row] = await getDb().select().from(inviteLinks).where(eq(inviteLinks.tokenHash, hashToken(rawToken))).limit(1);
  if (!row || !linkOpen(row)) return { ok: false };
  return { ok: true, role: row.role, teamIds: row.teamIds ?? [] };
}

/**
 * Claims one use of a link for a new user. Domain policy is re-checked.
 * Existing redemptions for the same user do not increment again.
 */
export async function redeemInviteLink(rawToken: string, userId: string, email: string): Promise<{ role: MemberRole; teamIds: string[] }> {
  await assertEmailDomainAllowed(email);
  const tokenHash = hashToken(rawToken);
  return getDb().transaction(async (tx) => {
    const [link] = await tx.select().from(inviteLinks).where(eq(inviteLinks.tokenHash, tokenHash)).for("update").limit(1);
    if (!link || !linkOpen(link)) throw new Error("This invite link is invalid, expired, or already used.");
    const [existing] = await tx
      .select({ id: inviteLinkRedemptions.id })
      .from(inviteLinkRedemptions)
      .where(and(eq(inviteLinkRedemptions.linkId, link.id), eq(inviteLinkRedemptions.userId, userId)))
      .limit(1);
    if (!existing) {
      const [updated] = await tx
        .update(inviteLinks)
        .set({ useCount: sql`${inviteLinks.useCount} + 1` })
        .where(
          and(
            eq(inviteLinks.id, link.id),
            isNull(inviteLinks.revokedAt),
            sql`(${inviteLinks.expiresAt} is null or ${inviteLinks.expiresAt} > now())`,
            sql`(${inviteLinks.maxUses} is null or ${inviteLinks.useCount} < ${inviteLinks.maxUses})`,
          ),
        )
        .returning();
      if (!updated) throw new Error("This invite link is invalid, expired, or already used.");
      await tx.insert(inviteLinkRedemptions).values({ linkId: link.id, userId });
    }
    return { role: link.role, teamIds: link.teamIds ?? [] };
  });
}
