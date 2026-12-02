import { customEmojis as customEmojisKey, getRedis } from "@cline/cache";
import { CUSTOM_EMOJI_SHORTCODE, MAX_CUSTOM_EMOJI_BYTES } from "@cline/config";
import { asc, eq } from "drizzle-orm";
import { getDb } from "../client.js";
import { mediaObjects } from "../schema/media.js";
import { customEmojis } from "../schema/preferences.js";
import { invalidateEmojiCache } from "./preferences.js";

const CACHE_TTL_SECONDS = 60;

export type CustomEmojiRecord = {
  id: string;
  shortcode: string;
  mediaId: string;
  contentType: string;
  createdBy: string | null;
  createdAt: string;
};

function normalizeShortcode(value: string): string {
  const shortcode = value.trim().toLowerCase().replace(/^:|:$/g, "");
  if (!CUSTOM_EMOJI_SHORTCODE.test(shortcode)) throw new Error("Shortcode must use lowercase letters, numbers, and underscores.");
  return shortcode;
}

async function readEmojis(): Promise<CustomEmojiRecord[]> {
  const rows = await getDb()
    .select({
      id: customEmojis.id,
      shortcode: customEmojis.shortcode,
      mediaId: customEmojis.mediaId,
      contentType: mediaObjects.contentType,
      createdBy: customEmojis.createdBy,
      createdAt: customEmojis.createdAt,
    })
    .from(customEmojis)
    .innerJoin(mediaObjects, eq(customEmojis.mediaId, mediaObjects.id))
    .orderBy(asc(customEmojis.shortcode));
  return rows.map((row) => ({ ...row, createdAt: row.createdAt.toISOString() }));
}

export async function listCustomEmojis(): Promise<CustomEmojiRecord[]> {
  try {
    const redis = await getRedis();
    if (redis.available) {
      const cached = await redis.get(customEmojisKey());
      if (cached) {
        try {
          const parsed = JSON.parse(cached) as CustomEmojiRecord[];
          if (Array.isArray(parsed)) return parsed;
        } catch {
          // Fall through to Postgres.
        }
      }
    }
    const records = await readEmojis();
    if (redis.available) await redis.set(customEmojisKey(), JSON.stringify(records), CACHE_TTL_SECONDS);
    return records;
  } catch (error) {
    try {
      return await readEmojis();
    } catch {
      throw error;
    }
  }
}

export async function createCustomEmoji(input: { shortcode: string; mediaId: string; createdBy: string }): Promise<CustomEmojiRecord> {
  const shortcode = normalizeShortcode(input.shortcode);
  const mediaRows = await getDb().select().from(mediaObjects).where(eq(mediaObjects.id, input.mediaId)).limit(1);
  const media = mediaRows[0];
  if (!media || media.ownerType !== "workspace") throw new Error("Upload the emoji image first.");
  if (!media.contentType.startsWith("image/")) throw new Error("Custom emoji must be an image.");
  if (media.byteSize == null || media.byteSize > MAX_CUSTOM_EMOJI_BYTES) throw new Error("Custom emoji must be 128KB or smaller.");
  try {
    const [row] = await getDb()
      .insert(customEmojis)
      .values({ shortcode, mediaId: media.id, createdBy: input.createdBy })
      .returning();
    if (!row) throw new Error("Could not save the emoji.");
    await invalidateEmojiCache();
    return {
      id: row.id,
      shortcode: row.shortcode,
      mediaId: row.mediaId,
      contentType: media.contentType,
      createdBy: row.createdBy,
      createdAt: row.createdAt.toISOString(),
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message.includes("custom_emojis_shortcode") || message.includes("duplicate key")) {
      throw new Error("That shortcode is already used.");
    }
    throw error;
  }
}

export async function deleteCustomEmoji(id: string): Promise<CustomEmojiRecord | null> {
  const existing = (await readEmojis()).find((emoji) => emoji.id === id) ?? null;
  const rows = await getDb().delete(customEmojis).where(eq(customEmojis.id, id)).returning();
  if (!rows[0]) return null;
  await invalidateEmojiCache();
  return existing ?? {
    id: rows[0].id,
    shortcode: rows[0].shortcode,
    mediaId: rows[0].mediaId,
    contentType: "image/png",
    createdBy: rows[0].createdBy,
    createdAt: rows[0].createdAt.toISOString(),
  };
}