import { NotificationsForm } from "@/components/settings/notifications-form";
import { requireUser } from "@/lib/auth";
import { getNotificationPrefs, getNotificationSettings } from "@cline/db";

export const dynamic = "force-dynamic";

export default async function NotificationsPage() {
  const session = await requireUser();
  const [notifications, settings] = await Promise.all([
    getNotificationPrefs(session.user.id),
    getNotificationSettings(session.user.id),
  ]);
  return <NotificationsForm initialPrefs={notifications} initialSettings={settings} />;
}