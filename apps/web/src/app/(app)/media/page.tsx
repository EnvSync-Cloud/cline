import { MediaManager } from "@/components/media/media-manager";
import { requireUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function MediaPage() {
  const session = await requireUser();
  return <MediaManager admin={session.user.role === "admin"} />;
}
