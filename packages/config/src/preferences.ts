import { z } from "zod";
import {
  COMMENT_SEND_KEYS,
  DIAGRAM_STYLES,
  DIGEST_FREQUENCIES,
  DISPLAY_NAME_MODES,
  FONT_SIZES,
  HOME_VIEWS,
  NOTIFICATION_EVENTS,
} from "./constants.js";

export const preferencesPatchSchema = z
  .object({
    displayNameMode: z.enum(DISPLAY_NAME_MODES).optional(),
    firstDayOfWeek: z.union([z.literal(0), z.literal(1), z.literal(6)]).optional(),
    defaultHomeView: z.enum(HOME_VIEWS).optional(),
    convertEmoticons: z.boolean().optional(),
    commentSendKey: z.enum(COMMENT_SEND_KEYS).optional(),
    fontSize: z.enum(FONT_SIZES).optional(),
    pointerCursors: z.boolean().optional(),
    underlineLinks: z.boolean().optional(),
    disableAnimated: z.boolean().optional(),
    theme: z.literal("dark").optional(),
    diagramStyle: z.enum(DIAGRAM_STYLES).optional(),
    uiState: z.record(z.string(), z.unknown()).optional(),
  })
  .strict();

export const notificationPrefSchema = z
  .object({
    eventType: z.enum(NOTIFICATION_EVENTS),
    inApp: z.boolean().optional(),
    email: z.boolean().optional(),
    slack: z.boolean().optional(),
  })
  .strict();

export const notificationSettingsSchema = z
  .object({
    quietHoursEnabled: z.boolean().optional(),
    quietStart: z.string().nullable().optional(),
    quietEnd: z.string().nullable().optional(),
    quietTz: z.string().nullable().optional(),
    digest: z.enum(DIGEST_FREQUENCIES).optional(),
    digestHour: z.number().int().min(0).max(23).optional(),
  })
  .strict();

export const profilePatchSchema = z
  .object({
    name: z.string().trim().max(80).nullable().optional(),
    timezone: z.string().trim().max(100).nullable().optional(),
    avatarMediaId: z.string().uuid().nullable().optional(),
  })
  .strict();

export const customEmojiCreateSchema = z
  .object({
    shortcode: z.string().trim().min(1).max(32),
    mediaId: z.string().uuid(),
  })
  .strict();