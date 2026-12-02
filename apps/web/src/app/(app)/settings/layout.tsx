import { SettingsNav } from "@/components/settings/settings-nav";
import { getSession } from "@/lib/auth";
import type { ReactNode } from "react";

export const dynamic = "force-dynamic";

export default async function SettingsLayout({ children }: { children: ReactNode }) {
  const session = await getSession();
  return (
    <div className="flex min-h-0 flex-1">
      <SettingsNav isAdmin={session?.user.role === "admin"} />
      <div className="min-w-0 flex-1 overflow-y-auto">{children}</div>
    </div>
  );
}
