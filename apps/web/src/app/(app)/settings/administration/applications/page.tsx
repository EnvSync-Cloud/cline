import { OAuthAppsPanel } from "@/components/settings/oauth-apps-panel";
import { SettingsForbidden } from "@/components/settings/forbidden";
import { getSession } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function ApplicationsSettingsPage() {
  const session = await getSession();
  if (session?.user.role !== "admin") return <SettingsForbidden />;
  return <OAuthAppsPanel />;
}
