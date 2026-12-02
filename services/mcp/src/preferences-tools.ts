import {
  customEmojiCreateSchema,
  notificationPrefSchema,
  notificationSettingsSchema,
  preferencesPatchSchema,
  profilePatchSchema,
} from "@cline/config";
import {
  createCustomEmoji,
  deleteCustomEmoji,
  findMediaById,
  getNotificationPrefs,
  getNotificationSettings,
  getPreferences,
  getProfile,
  listCustomEmojis,
  setNotificationPref,
  updateNotificationSettings,
  updatePreferences,
  updateProfile,
} from "@cline/db";
import { recordAudit } from "@cline/integrations";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { currentActor, requireAdmin, subjectUserId } from "./actor.js";

const userId = z.string().uuid().optional();

function jsonText(value: unknown) {
  return { content: [{ type: "text" as const, text: JSON.stringify(value, null, 2) }] };
}

function failure(error: unknown) {
  return {
    isError: true as const,
    content: [{ type: "text" as const, text: error instanceof Error ? error.message : "Tool failed" }],
  };
}

async function audited(action: string, entityType: string, entityId: string, metadata?: Record<string, unknown>) {
  await recordAudit({ actorId: currentActor().id, action, entityType, entityId, metadata });
}

export function registerPreferenceTools(server: McpServer) {
  server.tool("get_preferences", "Read preferences for the signed-in user. Admins may pass userId.", { userId }, async ({ userId: requested }) => {
    try {
      return jsonText(await getPreferences(await subjectUserId(requested)));
    } catch (error) {
      return failure(error);
    }
  });

  server.tool(
    "update_preferences",
    "Update preferences. Theme stays dark. Admins may pass userId.",
    { userId, ...preferencesPatchSchema.shape },
    async ({ userId: requested, ...patch }) => {
      try {
        const id = await subjectUserId(requested);
        const parsed = preferencesPatchSchema.parse(patch);
        const saved = await updatePreferences(id, parsed);
        await audited("preferences.updated", "user", id, { fields: Object.keys(parsed) });
        return jsonText(saved);
      } catch (error) {
        return failure(error);
      }
    },
  );

  server.tool("get_notification_preferences", "Read the notification channel matrix. Admins may pass userId.", { userId }, async ({ userId: requested }) => {
    try {
      return jsonText(await getNotificationPrefs(await subjectUserId(requested)));
    } catch (error) {
      return failure(error);
    }
  });

  server.tool(
    "set_notification_preference",
    "Set in-app, email, or Slack delivery for one event. Admins may pass userId.",
    { userId, ...notificationPrefSchema.shape },
    async ({ userId: requested, ...patch }) => {
      try {
        const id = await subjectUserId(requested);
        const parsed = notificationPrefSchema.parse(patch);
        const saved = await setNotificationPref(id, parsed.eventType, parsed);
        await audited("notification_preference.updated", "user", id, { eventType: parsed.eventType });
        return jsonText(saved);
      } catch (error) {
        return failure(error);
      }
    },
  );

  server.tool("get_notification_settings", "Read quiet hours and digest settings. Admins may pass userId.", { userId }, async ({ userId: requested }) => {
    try {
      return jsonText(await getNotificationSettings(await subjectUserId(requested)));
    } catch (error) {
      return failure(error);
    }
  });

  server.tool(
    "update_notification_settings",
    "Update quiet hours and digest settings. Slack webhooks are not writable here.",
    { userId, ...notificationSettingsSchema.shape },
    async ({ userId: requested, ...patch }) => {
      try {
        const id = await subjectUserId(requested);
        const parsed = notificationSettingsSchema.parse(patch);
        const saved = await updateNotificationSettings(id, parsed);
        await audited("notification_settings.updated", "user", id, { fields: Object.keys(parsed) });
        return jsonText(saved);
      } catch (error) {
        return failure(error);
      }
    },
  );

  server.tool("get_profile", "Read a profile. Admins may pass userId.", { userId }, async ({ userId: requested }) => {
    try {
      return jsonText(await getProfile(await subjectUserId(requested)));
    } catch (error) {
      return failure(error);
    }
  });

  server.tool(
    "update_profile",
    "Update display name, time zone, or avatar media id. Admins may pass userId.",
    { userId, ...profilePatchSchema.shape },
    async ({ userId: requested, ...patch }) => {
      try {
        const id = await subjectUserId(requested);
        const parsed = profilePatchSchema.parse(patch);
        let avatarUrl: string | null | undefined;
        if (parsed.avatarMediaId !== undefined) {
          if (!parsed.avatarMediaId) {
            avatarUrl = null;
          } else {
            const media = await findMediaById(parsed.avatarMediaId);
            if (!media || media.ownerType !== "workspace" || !media.contentType.startsWith("image/")) {
              throw new Error("Upload an image for the avatar.");
            }
            avatarUrl = `/api/media/${media.id}`;
          }
        }
        const saved = await updateProfile(id, { name: parsed.name, timezone: parsed.timezone, avatarUrl });
        await audited("profile.updated", "user", id, { fields: Object.keys(parsed) });
        return jsonText(saved);
      } catch (error) {
        return failure(error);
      }
    },
  );

  server.tool("list_custom_emojis", "List workspace custom emojis.", {}, async () => {
    try {
      currentActor();
      return jsonText(await listCustomEmojis());
    } catch (error) {
      return failure(error);
    }
  });

  server.tool("create_custom_emoji", "Create a custom emoji from an existing workspace image. Admin only.", customEmojiCreateSchema.shape, async (input) => {
    try {
      const admin = requireAdmin();
      const parsed = customEmojiCreateSchema.parse(input);
      const emoji = await createCustomEmoji({ ...parsed, createdBy: admin.id });
      await audited("custom_emoji.created", "custom_emoji", emoji.id, { shortcode: emoji.shortcode });
      return jsonText(emoji);
    } catch (error) {
      return failure(error);
    }
  });

  server.tool("delete_custom_emoji", "Delete a custom emoji. Admin only.", { id: z.string().uuid() }, async ({ id }) => {
    try {
      requireAdmin();
      const emoji = await deleteCustomEmoji(id);
      if (!emoji) return failure(new Error("Emoji not found."));
      await audited("custom_emoji.deleted", "custom_emoji", emoji.id, { shortcode: emoji.shortcode });
      return jsonText(emoji);
    } catch (error) {
      return failure(error);
    }
  });
}
