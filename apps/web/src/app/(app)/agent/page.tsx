import { McpConnectHint } from "@/components/settings/mcp-connect-client";
import { requireUser } from "@/lib/auth";
import { displayIssueKey } from "@cline/config";
import { listDelegatedIssues } from "@cline/db";
import Link from "next/link";

export const dynamic = "force-dynamic";

export default async function AgentPage() {
  const { user } = await requireUser();
  const items = await listDelegatedIssues(user.role === "admin" ? {} : { userId: user.id });
  const questions = items.filter((issue) => issue.latestAgentKind === "question");
  const replies = items.filter((issue) => issue.latestAgentKind === "response" || issue.latestAgentKind === "thought" || issue.latestAgentKind === "comment");

  function card(issue: (typeof items)[number]) {
    return (
      <li key={issue.id} className="rounded-md border border-border px-3 py-2">
        <div className="flex items-center gap-2">
          <Link href={`/issues/${displayIssueKey(issue)}`} className="text-sm hover:underline">
            <span className="text-muted-foreground">{displayIssueKey(issue)}</span> {issue.title}
          </Link>
          {issue.delegateAppName ? <span className="rounded-full bg-[#5e6ad2]/15 px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide text-[#a5b4fc]">Agent</span> : null}
          {issue.latestAgentKind && issue.latestAgentKind !== "comment" ? <span className="text-[10px] uppercase text-muted-foreground">{issue.latestAgentKind}</span> : null}
        </div>
        <p className="text-xs text-muted-foreground">
          {issue.delegateAppName ?? "Agent"} · {issue.state}
          {issue.assigneeName ? ` · ${issue.assigneeName}` : ""}
        </p>
      </li>
    );
  }

  return (
    <section className="min-h-screen">
      <header className="flex h-12 items-center border-b border-border px-4">
        <h1 className="text-sm font-medium">Agents</h1>
      </header>
      <div className="mx-auto flex max-w-3xl flex-col gap-6 px-6 py-6">
        <McpConnectHint />
        <section>
          <h2 className="mb-2 text-[13px] font-medium">Awaiting a person</h2>
          <ul className="flex flex-col gap-2">{questions.length === 0 ? <li className="text-sm text-muted-foreground">No open questions.</li> : questions.map(card)}</ul>
        </section>
        <section>
          <h2 className="mb-2 text-[13px] font-medium">Recent agent replies</h2>
          <ul className="flex flex-col gap-2">{replies.length === 0 ? <li className="text-sm text-muted-foreground">No agent replies yet.</li> : replies.map(card)}</ul>
        </section>
        <section>
          <h2 className="mb-2 text-[13px] font-medium">Delegated issues</h2>
          <ul className="flex flex-col gap-2">{items.length === 0 ? <li className="text-sm text-muted-foreground">Nothing is delegated.</li> : items.map(card)}</ul>
        </section>
      </div>
    </section>
  );
}
