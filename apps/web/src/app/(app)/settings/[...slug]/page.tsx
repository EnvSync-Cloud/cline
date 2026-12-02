import { SettingsForbidden } from "@/components/settings/forbidden";
import { PhaseStub } from "@/components/shell/phase-stub";
import { getSession } from "@/lib/auth";

export const dynamic = "force-dynamic";

const PHASES: Record<string, [string, number]> = {
  integrations: ["Integrations", 5],
  "integrations/github": ["GitHub", 5],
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
