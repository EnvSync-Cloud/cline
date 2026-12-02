import { SettingsForbidden } from "@/components/settings/forbidden";
import { EmptyState } from "@cline/ui";
import { getAccountSession } from "@/lib/auth";
import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

export default async function SettingsStubPage({ params }: { params: Promise<{ slug: string[] }> }) {
  const { slug } = await params;
  const path = slug.join("/");
  if (path.startsWith("administration")) {
    const session = await getAccountSession();
    if (session?.user.status && session.user.status !== "active") redirect("/suspended");
    if (session?.user.role !== "admin") return <SettingsForbidden />;
  }
  return <EmptyState title="Settings" description="This settings page does not exist." />;
}
