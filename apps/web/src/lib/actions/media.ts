"use server";

import { MEDIA_OWNER_TYPES } from "@cline/config";
import { getMediaUsage, listMedia, markMediaDeleted, orphanedMediaIds } from "@cline/db";
import { deleteStoredObject } from "@cline/integrations";
import { thumbnailObjectKey } from "@/lib/media-thumbnails";
import { z } from "zod";
import { actor, audit } from "../action-context";

async function removeObject(objectKey: string) {
  try {
    const stored = await deleteStoredObject(objectKey);
    try {
      await deleteStoredObject(thumbnailObjectKey(objectKey));
    } catch {
      // Best-effort thumbnail cleanup; the original delete already succeeded.
    }
    return stored;
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not delete the file from storage";
    throw new Error(message);
  }
}

export async function listMediaAction(input?: { mime?: string; ownerType?: string; uploadedBy?: string; orphaned?: boolean }) {
  await actor();
  const parsed = z
    .object({
      mime: z.string().max(80).optional(),
      ownerType: z.enum(MEDIA_OWNER_TYPES).optional(),
      uploadedBy: z.string().uuid().optional(),
      orphaned: z.boolean().optional(),
    })
    .parse(input ?? {});
  return listMedia(parsed);
}

export async function deleteMediaAction(id: string, confirm: boolean) {
  const user = await actor();
  const parsed = z.string().uuid().parse(id);
  const usage = await getMediaUsage(parsed);
  if (usage.length > 0 && !confirm) throw new Error("This file is still linked. Confirm to delete it.");
  const rows = await listMedia({ includeDeleted: false });
  const media = rows.find((row) => row.id === parsed);
  if (!media) throw new Error("File not found");
  const stored = await removeObject(media.objectKey);
  const deleted = await markMediaDeleted(parsed);
  if (!deleted) throw new Error("File not found");
  await audit("media.deleted", "media", parsed, { objectKey: media.objectKey, links: usage.length, r2: stored.deleted, r2Skipped: stored.skipped, by: user.id });
  return { id: parsed, r2Skipped: stored.skipped };
}

export async function deleteOrphanedMediaAction() {
  const user = await actor();
  if (user.role !== "admin") throw new Error("Only an admin can delete orphaned files.");
  const rows = await orphanedMediaIds();
  let count = 0;
  for (const row of rows) {
    const stored = await removeObject(row.objectKey);
    const deleted = await markMediaDeleted(row.id);
    if (!deleted) continue;
    count += 1;
    await audit("media.deleted", "media", row.id, { orphaned: true, r2: stored.deleted, r2Skipped: stored.skipped });
  }
  return count;
}
