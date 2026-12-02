import { SettingsForbidden } from "@/components/settings/forbidden";
import { getSession } from "@/lib/auth";
import type { ReactNode } from "react";

export default async function AdministrationLayout({ children }: { children: ReactNode }) {
  const session = await getSession();
  if (session?.user.role !== "admin") return <SettingsForbidden />;
  return children;
}
