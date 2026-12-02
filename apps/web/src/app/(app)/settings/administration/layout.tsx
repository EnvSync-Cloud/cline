import { SettingsForbidden } from "@/components/settings/forbidden";
import { getAccountSession } from "@/lib/auth";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";

export default async function AdministrationLayout({ children }: { children: ReactNode }) {
  const session = await getAccountSession();
  if (session?.user.status && session.user.status !== "active") redirect("/suspended");
  if (session?.user.role !== "admin") return <SettingsForbidden />;
  return children;
}
