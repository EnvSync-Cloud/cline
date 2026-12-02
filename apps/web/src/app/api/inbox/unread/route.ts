import { getSession } from "@/lib/auth";
import { unreadCount } from "@cline/db";

export const dynamic = "force-dynamic";

export async function GET() {
  const session = await getSession();
  if (!session) return Response.json({ count: 0 }, { status: 401 });
  return Response.json({ count: await unreadCount(session.user.id) });
}
