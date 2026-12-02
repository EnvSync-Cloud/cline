import { eq } from "drizzle-orm";
import { getDb } from "../client.js";
import { mediaObjects } from "../schema/index.js";

export async function findMediaById(id: string) {
  const rows = await getDb().select().from(mediaObjects).where(eq(mediaObjects.id, id)).limit(1);
  return rows[0] ?? null;
}

export async function findMediaByKey(objectKey: string) {
  const rows = await getDb().select().from(mediaObjects).where(eq(mediaObjects.objectKey, objectKey)).limit(1);
  return rows[0] ?? null;
}
