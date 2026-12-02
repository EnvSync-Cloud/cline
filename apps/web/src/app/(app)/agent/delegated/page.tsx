import { PillTab, SubHeader, TopBar } from "@/components/linear/chrome";
import { McpConnectHint } from "@/components/settings/mcp-connect-client";
import { requireUser } from "@/lib/auth";
import { displayIssueKey } from "@cline/config";
import { listDelegatedIssues } from "@cline/db";
import Link from "next/link";

export const dynamic = "force-dynamic";

export default async function DelegatedAgentPage() {
  const { user } = await requireUser();
  const items = await listDelegatedIssues(user.role === "admin" ? {} : { userId: user.id });
  const questions = items.filter((issue) => issue.latestAgentKind === "question");
  const replies = items.filter((issue) => issue.latestAgentKind === "response" || issue.latestAgentKind === "thought" || issue.latestAgentKind === "comment");

  function card(issue: (typeof items)[number]) {
    return (
      <li key={issue.id} className="rounded-md border border-white/[0.06] px-3 py-2">
        <div className="flex items-center gap-2">
          <Link href={`/issues/${displayIssueKey(issue)}`} className="text-[13px] hover:underline">
            <span className="text-muted-foreground">{displayIssueKey(issue)}</span> {issue.title}
          </Link>
          {issue.delegateAppName ? <span className="rounded-full bg-[#5e6ad2]/15 px-1.5 py-0.5 text-[11px] font-medium text-[#a5b4fc]">Agent</span> : null}
          {issue.latestAgentKind && issue.latestAgentKind !== "comment" ? <span className="text-[12px] text-muted-foreground">{issue.latestAgentKind}</span> : null}
        </div>
        <p className="text-[12px] text-muted-foreground">
          {issue.delegateAppName ?? "Agent"} · {issue.state}
          {issue.assigneeName ? ` · ${issue.assigneeName}` : ""}
        </p>
      </li>
    );
  }

  return (
    <section className="flex min-h-full flex-col bg-surface-base">
      <TopBar>
        <span className="font-medium">Agent</span>
      </TopBar>
      <SubHeader>
        <PillTab href="/agent">Chat</PillTab>
        <PillTab href="/agent/delegated" active>
          Delegated
        </PillTab>
      </SubHeader>
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-6 py-6">
        <McpConnectHint />
        <section>
          <h2 className="mb-2 text-[13px] font-medium">Awaiting a person</h2>
          <ul className="flex flex-col gap-2">{questions.length === 0 ? <li className="text-[13px] text-muted-foreground">No open questions.</li> : questions.map(card)}</ul>
        </section>
        <section>
          <h2 className="mb-2 text-[13px] font-medium">Recent agent replies</h2>
          <ul className="flex flex-col gap-2">{replies.length === 0 ? <li className="text-[13px] text-muted-foreground">No agent replies yet.</li> : replies.map(card)}</ul>
        </section>
        <section>
          <h2 className="mb-2 text-[13px] font-medium">Delegated issues</h2>
          <ul className="flex flex-col gap-2">{items.length === 0 ? <li className="text-[13px] text-muted-foreground">Nothing is delegated.</li> : items.map(card)}</ul>
        </section>
      </div>
    </section>
  );
}
