import { OAuthAppsPanel } from "@/components/settings/oauth-apps-panel";
import { SettingsForbidden } from "@/components/settings/forbidden";
import { getSession } from "@/lib/auth";
import { oauthIssuer } from "@/lib/oauth-metadata";

export const dynamic = "force-dynamic";

export default async function ApplicationsSettingsPage() {
  const session = await getSession();
  if (session?.user.role !== "admin") return <SettingsForbidden />;
  return <OAuthAppsPanel issuer={oauthIssuer()} />;
}
