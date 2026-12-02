import { ViewDetail } from "@/components/views/view-detail";
import { loadViewDetail } from "@/components/views/load";
import { getSession } from "@/lib/auth";
import { notFound } from "next/navigation";

export const dynamic = "force-dynamic";

export default async function ViewPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await getSession();
  if (!session) notFound();
  const data = await loadViewDetail(id, session.user);
  if (!data) notFound();
  return <ViewDetail data={data} />;
}
