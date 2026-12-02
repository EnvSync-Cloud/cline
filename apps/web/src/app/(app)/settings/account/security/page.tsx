import { SecurityPanel } from "@/components/settings/security-panel";
import { requireUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function SecurityPage() {
  await requireUser();
  return <SecurityPanel />;
}
