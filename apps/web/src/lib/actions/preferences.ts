"use server";

import { notificationPrefSchema, notificationSettingsSchema, preferencesPatchSchema, profilePatchSchema } from "@cline/config";
import {
  findMediaById,
  getNotificationPrefs,
  getNotificationSettings,
  getPreferences,
  getProfile,
  setNotificationPref,
  updateNotificationSettings,
  updatePreferences,
  updateProfile,
} from "@cline/db";
import { revalidatePath } from "next/cache";
import { audit, actor } from "../action-context";

async function viewer() {
  return actor();
}

export async function updatePreferencesAction(input: unknown) {
  const user = await viewer();
  const patch = preferencesPatchSchema.parse(input);
  const saved = await updatePreferences(user.id, patch);
  await audit("preferences.updated", "user", user.id, { fields: Object.keys(patch) });
  revalidatePath("/", "layout");
  return saved;
}

export async function updateProfileAction(input: unknown) {
  const user = await viewer();
  const patch = profilePatchSchema.parse(input);
  let avatarUrl: string | null | undefined;
  if (patch.avatarMediaId !== undefined) {
    if (!patch.avatarMediaId) {
      avatarUrl = null;
    } else {
      const media = await findMediaById(patch.avatarMediaId);
      if (!media || media.ownerType !== "workspace" || !media.contentType.startsWith("image/")) {
        throw new Error("Upload an image for your avatar.");
      }
      avatarUrl = `/api/media/${media.id}`;
    }
  }
  const saved = await updateProfile(user.id, {
    name: patch.name,
    timezone: patch.timezone,
    avatarUrl,
  });
  await audit("profile.updated", "user", user.id, { fields: Object.keys(patch) });
  revalidatePath("/", "layout");
  return saved;
}

export async function setNotificationPrefAction(input: unknown) {
  const user = await viewer();
  const patch = notificationPrefSchema.parse(input);
  const saved = await setNotificationPref(user.id, patch.eventType, patch);
  await audit("notification_preference.updated", "user", user.id, { eventType: patch.eventType });
  return saved;
}

export async function updateNotificationSettingsAction(input: unknown) {
  const user = await viewer();
  const patch = notificationSettingsSchema.parse(input);
  const saved = await updateNotificationSettings(user.id, patch);
  await audit("notification_settings.updated", "user", user.id, { fields: Object.keys(patch) });
  return saved;
}

export async function loadAccountSettingsAction() {
  const user = await viewer();
  const [preferences, profile, notifications, settings] = await Promise.all([
    getPreferences(user.id),
    getProfile(user.id),
    getNotificationPrefs(user.id),
    getNotificationSettings(user.id),
  ]);
  return { preferences, profile, notifications, settings };
}