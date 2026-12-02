import { MyIssues } from "@/components/my-issues/my-issues";
import { loadMyIssues } from "@/components/my-issues/load";
import { MY_ISSUES_TABS, type MyIssuesTab } from "@/components/my-issues/types";
import { getSession } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function MyIssuesPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const session = await getSession();
  if (!session) return null;
  const { tab } = await searchParams;
  const active: MyIssuesTab = MY_ISSUES_TABS.find((item) => item.id === tab)?.id ?? "assigned";
  const data = await loadMyIssues(active, session.user);
  return <MyIssues data={data} />;
}
