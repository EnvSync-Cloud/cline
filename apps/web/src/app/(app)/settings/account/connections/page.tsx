import { ConnectionsPanel } from "@/components/settings/connections-panel";
import { requireUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function ConnectionsPage() {
  await requireUser();
  return <ConnectionsPanel />;
}
