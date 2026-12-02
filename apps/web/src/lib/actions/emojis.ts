"use server";

import { customEmojiCreateSchema } from "@cline/config";
import { createCustomEmoji, deleteCustomEmoji, listCustomEmojis } from "@cline/db";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { audit, requireAdmin } from "../action-context";

export async function createCustomEmojiAction(input: unknown) {
  const admin = await requireAdmin();
  const parsed = customEmojiCreateSchema.parse(input);
  const emoji = await createCustomEmoji({ ...parsed, createdBy: admin.id });
  await audit("custom_emoji.created", "custom_emoji", emoji.id, { shortcode: emoji.shortcode });
  revalidatePath("/", "layout");
  revalidatePath("/settings/features/emojis");
  return emoji;
}

export async function deleteCustomEmojiAction(id: string) {
  const admin = await requireAdmin();
  const emojiId = z.string().uuid().parse(id);
  const emoji = await deleteCustomEmoji(emojiId);
  if (!emoji) throw new Error("Emoji not found.");
  await audit("custom_emoji.deleted", "custom_emoji", emoji.id, { shortcode: emoji.shortcode, actorId: admin.id });
  revalidatePath("/", "layout");
  revalidatePath("/settings/features/emojis");
  return emoji;
}

export async function listCustomEmojisAction() {
  await requireAdmin();
  return listCustomEmojis();
}