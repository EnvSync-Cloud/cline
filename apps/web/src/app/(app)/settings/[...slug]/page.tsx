import { SettingsForbidden } from "@/components/settings/forbidden";
import { PhaseStub } from "@/components/shell/phase-stub";
import { getSession } from "@/lib/auth";

export const dynamic = "force-dynamic";

const PHASES: Record<string, [string, number]> = {
  "account/preferences": ["Preferences", 2],
  "account/profile": ["Profile", 2],
  "account/notifications": ["Notifications", 2],
  "account/security": ["Security & access", 6],
  "account/connections": ["Connected accounts", 6],
  "issues/labels": ["Labels", 3],
  "issues/templates": ["Templates", 3],
  "projects/labels": ["Project labels", 4],
  "projects/templates": ["Project templates", 4],
  "projects/statuses": ["Project statuses", 4],
  "projects/updates": ["Project updates", 4],
  "features/initiatives": ["Initiatives", 4],
  "features/documents": ["Documents", 3],
  "features/releases": ["Releases", 4],
  "features/emojis": ["Emojis", 2],
  integrations: ["Integrations", 5],
  "integrations/github": ["GitHub", 5],
  "administration/security": ["Security", 6],
  "administration/mcp": ["MCP connectors", 6],
  "administration/api": ["API", 7],
  "administration/applications": ["Applications", 7],
  "administration/usage": ["Usage & limits", 8],
  "administration/import-export": ["Import & export", 8],
};

export default async function SettingsStubPage({ params }: { params: Promise<{ slug: string[] }> }) {
  const { slug } = await params;
  const path = slug.join("/");
  if (path.startsWith("administration")) {
    const session = await getSession();
    if (session?.user.role !== "admin") return <SettingsForbidden />;
  }
  const match = PHASES[path];
  if (!match) return <PhaseStub title="Settings" phase={2} />;
  return <PhaseStub title={match[0]} phase={match[1]} />;
}
