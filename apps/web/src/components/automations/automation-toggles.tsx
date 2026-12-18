"use client";

import { setAutomationAction } from "@/lib/actions";
import { Switch, toast } from "@cline/ui";
import { ArrowRight, CircleCheck, GitBranch, GitPullRequest, Github, Link2, MessageSquare, RefreshCw } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";

/** Workspace automations as Linear rows: icon, name, trigger → action, switch. */
export function AutomationToggles({
  branchAutoLink,
  repoSyncEnabled,
  githubAskEnabled = false,
  isAdmin,
  discordHooks = 0,
  syncingRepos = 0,
  totalRepos = 0,
}: {
  branchAutoLink: boolean;
  repoSyncEnabled: boolean;
  githubAskEnabled?: boolean;
  isAdmin: boolean;
  discordHooks?: number;
  syncingRepos?: number;
  totalRepos?: number;
}) {
  const router = useRouter();
  const [pending, setPending] = useState(false);

  async function toggle(patch: { branchAutoLink?: boolean; repoSyncEnabled?: boolean; githubAskEnabled?: boolean }) {
    setPending(true);
    try {
      await setAutomationAction(patch);
      router.refresh();
    } catch (error) {
      toast("Could not save", error instanceof Error ? error.message : "Could not save.");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="overflow-hidden rounded-lg border border-border/70">
      <Row
        icon={<GitBranch className="h-3.5 w-3.5" />}
        color="#5e6ad2"
        title="Branch auto-link"
        flow={[<GitPullRequest key="a" className="h-3.5 w-3.5" />, "Branch or PR named with an issue key", <Link2 key="b" className="h-3.5 w-3.5" />, "Link to issue"]}
        control={<Switch checked={branchAutoLink} disabled={!isAdmin || pending} onCheckedChange={(checked) => void toggle({ branchAutoLink: checked })} label="Branch auto-link" />}
      />
      <Row
        icon={<MessageSquare className="h-3.5 w-3.5" />}
        color="#f2c94c"
        title="GitHub /ask"
        flow={[<Github key="a" className="h-3.5 w-3.5" />, "Comment starts with /ask", <MessageSquare key="b" className="h-3.5 w-3.5" />, "Read-only reply"]}
        control={<Switch checked={githubAskEnabled} disabled={!isAdmin || pending} onCheckedChange={(checked) => void toggle({ githubAskEnabled: checked })} label="GitHub /ask" />}
      />
      <Row
        icon={<RefreshCw className="h-3.5 w-3.5" />}
        color="#4cb782"
        title="Repo to board sync"
        meta={`${syncingRepos} of ${totalRepos} repos`}
        flow={[<Github key="a" className="h-3.5 w-3.5" />, "GitHub issue changed", <CircleCheck key="b" className="h-3.5 w-3.5" />, "Update board"]}
        control={<Switch checked={repoSyncEnabled} disabled={!isAdmin || pending} onCheckedChange={(checked) => void toggle({ repoSyncEnabled: checked })} label="Repo to board sync" />}
      />
      <Row
        icon={<MessageSquare className="h-3.5 w-3.5" />}
        color="#8b5cf6"
        title="Discord project hooks"
        meta={`${discordHooks} enabled`}
        flow={[<CircleCheck key="a" className="h-3.5 w-3.5" />, "Project status or update", <MessageSquare key="b" className="h-3.5 w-3.5" />, "Send to Discord"]}
        control={
          <Link href="/settings/projects/updates" className="inline-flex h-7 items-center rounded-md px-2 text-[12px] text-muted-foreground hover:bg-accent hover:text-foreground">
            Configure
          </Link>
        }
      />
    </div>
  );
}

function Row({ icon, color, title, meta, flow, control }: { icon: ReactNode; color: string; title: string; meta?: string; flow: ReactNode[]; control: ReactNode }) {
  return (
    <div className="flex h-12 items-center gap-3 border-b border-border/40 px-4 last:border-b-0">
      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md" style={{ background: `${color}26`, color }}>
        {icon}
      </span>
      <span className="w-48 shrink-0 truncate font-medium">{title}</span>
      <span className="flex min-w-0 flex-1 items-center gap-1.5 truncate text-[12px] text-muted-foreground">
        {flow[0]}
        <span className="truncate">{flow[1]}</span>
        <ArrowRight className="h-3 w-3 shrink-0 opacity-60" />
        {flow[2]}
        <span className="truncate">{flow[3]}</span>
      </span>
      {meta ? <span className="shrink-0 text-[12px] text-muted-foreground">{meta}</span> : null}
      {control}
    </div>
  );
}
