"use server";

import { findMediaById, updateWorkspaceSettings } from "@cline/db";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { audit, requireAdmin } from "../action-context";

const settingsSchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  timezone: z.string().trim().min(1).optional(),
  fiscalYearStartMonth: z.number().int().min(1).max(12).optional(),
  allowedEmailDomains: z.array(z.string()).optional(),
  domainPolicy: z.enum(["restrict_invites", "off"]).optional(),
  approvedEvents: z.array(z.string()).optional(),
  announcementChannelEnabled: z.boolean().optional(),
  initiativeDefaults: z.object({ status: z.string().min(1), health: z.string().min(1) }).optional(),
  releaseDefaults: z.object({ status: z.string().min(1) }).optional(),
});

async function save(patch: z.infer<typeof settingsSchema> & { logoMediaId?: string | null; logoKey?: string | null }) {
  const admin = await requireAdmin();
  const settings = await updateWorkspaceSettings({ ...patch, updatedBy: admin.id });
  await audit("workspace.updated", "workspace", "1", { fields: Object.keys(patch) });
  revalidatePath("/", "layout");
  return settings;
}

export async function updateWorkspaceAction(input: z.infer<typeof settingsSchema>) {
  return save(settingsSchema.parse(input));
}

export async function updateWorkspaceNameAction(name: string) {
  return save(settingsSchema.parse({ name }));
}

export async function setWorkspaceLogoAction(mediaId: string) {
  await requireAdmin();
  const id = z.string().uuid().parse(mediaId);
  const media = await findMediaById(id);
  if (!media || media.ownerType !== "workspace") throw new Error("Upload a workspace logo first.");
  return save({ logoMediaId: media.id, logoKey: media.objectKey });
}

export async function clearWorkspaceLogoAction() {
  return save({ logoMediaId: null, logoKey: null });
}
