"use client";

import { linkReviewAction } from "@/lib/actions";
import { cn, toast } from "@cline/ui";
import { ChevronDown, ExternalLink, GitMerge, GitPullRequest, GitPullRequestClosed, GitPullRequestDraft } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Crumb, Initials, PillTab, SubHeader, TopBar, ghostButtonClass, shortDate } from "@/components/linear/chrome";

export type ReviewRow = {
  id: string;
  title: string;
  number: string;
  repo: string;
  state: "open" | "merged" | "closed" | "draft";
  url: string | null;
  authorLogin: string | null;
  reviewerLogins: string[];
  issueId: string | null;
  lastSyncedAt: string | null;
};

const GROUPS: { state: ReviewRow["state"]; label: string }[] = [
  { state: "open", label: "Open" },
  { state: "draft", label: "Draft" },
  { state: "merged", label: "Merged" },
  { state: "closed", label: "Closed" },
];

const STATE_LABEL: Record<ReviewRow["state"], string> = { open: "Open", draft: "Draft", merged: "Merged", closed: "Closed" };

function PrIcon({ state, className }: { state: ReviewRow["state"]; className?: string }) {
  if (state === "merged") return <GitMerge className={cn("h-3.5 w-3.5 text-[#8b5cf6]", className)} />;
  if (state === "closed") return <GitPullRequestClosed className={cn("h-3.5 w-3.5 text-[#eb5757]", className)} />;
  if (state === "draft") return <GitPullRequestDraft className={cn("h-3.5 w-3.5 text-muted-foreground", className)} />;
  return <GitPullRequest className={cn("h-3.5 w-3.5 text-[#4cb782]", className)} />;
}

export function ReviewsView({
  tab,
  rows,
  selected,
  issue,
  hasLogin,
  warning,
}: {
  tab: "created" | "review";
  rows: ReviewRow[];
  selected: ReviewRow | null;
  issue: { id: string; title: string } | null;
  hasLogin: boolean;
  warning?: string | null;
}) {
  const base = tab === "review" ? "/reviews?tab=review" : "/reviews";
  const sep = tab === "review" ? "&" : "?";
  return (
    <section className="flex h-full min-h-full flex-col text-[13px]">
      <TopBar>
        <Crumb current>Reviews</Crumb>
      </TopBar>
      <div className="flex min-h-0 flex-1">
        <div className="flex w-[380px] shrink-0 flex-col border-r border-border/70">
          <SubHeader>
            <PillTab href="/reviews" active={tab === "created"}>
              Created
            </PillTab>
            <PillTab href="/reviews?tab=review" active={tab === "review"}>
              To review
            </PillTab>
          </SubHeader>
          <div className="min-h-0 flex-1 overflow-y-auto">
            {warning && hasLogin && rows.length > 0 ? <p className="border-b border-border/40 px-4 py-2 text-[12px] leading-5 text-muted-foreground">{warning}</p> : null}
            {!hasLogin ? (
              <p className="px-4 py-6 text-muted-foreground">
                <Link href="/settings/integrations/github" className="text-foreground hover:underline">
                  Set your GitHub login
                </Link>{" "}
                to see pull requests
              </p>
            ) : rows.length === 0 ? (
              <div className="px-4 py-6 text-muted-foreground">
                <p>No pull requests</p>
                {warning ? <p className="mt-2 text-[12px] leading-5">{warning}</p> : null}
              </div>
            ) : null}
            {GROUPS.map((group) => {
              const items = rows.filter((row) => row.state === group.state);
              if (items.length === 0) return null;
              return (
                <div key={group.state}>
                  <div className="flex h-8 items-center gap-2 border-b border-border/40 bg-card/30 px-4">
                    <ChevronDown className="h-3 w-3 text-muted-foreground" />
                    <span className="font-medium">{group.label}</span>
                    <span className="text-muted-foreground">{items.length}</span>
                  </div>
                  {items.map((row) => (
                    <Link
                      key={row.id}
                      href={`${base}${sep}pr=${row.id}`}
                      className={cn("flex h-12 flex-col justify-center gap-0.5 border-b border-border/40 px-4 hover:bg-accent/50", selected?.id === row.id && "bg-accent/60")}
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        <PrIcon state={row.state} />
                        <span className="truncate font-medium">{row.title}</span>
                      </span>
                      <span className="truncate pl-[22px] text-[12px] text-muted-foreground">
                        {row.repo} #{row.number}
                        {row.authorLogin ? ` · ${row.authorLogin}` : ""}
                      </span>
                    </Link>
                  ))}
                </div>
              );
            })}
          </div>
        </div>
        {selected ? (
          <div className="flex min-w-0 flex-1">
            <div className="min-w-0 flex-1 overflow-y-auto">
              <SubHeader
                actions={
                  selected.url ? (
                    <a href={selected.url} target="_blank" rel="noreferrer" className={ghostButtonClass}>
                      <ExternalLink />
                      Open on GitHub
                    </a>
                  ) : null
                }
              >
                <PillTab active>Overview</PillTab>
              </SubHeader>
              <div className="mx-auto w-full max-w-[680px] px-6 pt-10">
                <p className="text-[12px] text-muted-foreground">
                  {selected.repo} #{selected.number}
                </p>
                <h1 className="mt-1 text-[22px] font-semibold leading-tight tracking-[-0.01em]">{selected.title}</h1>
                <div className="mt-4 flex items-center gap-2 text-[12px] text-muted-foreground">
                  <span className="inline-flex h-6 items-center gap-1.5 rounded-full border border-border/80 px-2 text-foreground/90">
                    <PrIcon state={selected.state} />
                    {STATE_LABEL[selected.state]}
                  </span>
                  {selected.authorLogin ? (
                    <>
                      <Initials name={selected.authorLogin} size={16} />
                      <span className="text-foreground/90">{selected.authorLogin}</span>
                    </>
                  ) : null}
                  {selected.lastSyncedAt ? <span>· synced {shortDate(selected.lastSyncedAt)}</span> : null}
                </div>
              </div>
            </div>
            <aside className="w-[280px] shrink-0 overflow-y-auto border-l border-border/70 px-5 py-5">
              <RailRow label="Status">
                <PrIcon state={selected.state} />
                {STATE_LABEL[selected.state]}
              </RailRow>
              <RailRow label="Resolves">
                {issue ? (
                  <Link href={`/issues/${issue.id}`} className="truncate hover:underline">
                    {issue.title}
                  </Link>
                ) : (
                  <LinkPull row={selected} />
                )}
              </RailRow>
              <RailRow label="Reviewers">
                {selected.reviewerLogins.length === 0 ? (
                  <span className="text-muted-foreground">No reviewers</span>
                ) : (
                  <span className="flex flex-col gap-1.5">
                    {selected.reviewerLogins.map((login) => (
                      <span key={login} className="flex items-center gap-2">
                        <Initials name={login} size={16} />
                        {login}
                      </span>
                    ))}
                  </span>
                )}
              </RailRow>
              <RailRow label="Repository">{selected.repo}</RailRow>
            </aside>
          </div>
        ) : (
          <div className="flex flex-1 items-center justify-center text-muted-foreground">{hasLogin && rows.length > 0 ? "Select a pull request" : null}</div>
        )}
      </div>
    </section>
  );
}

function LinkPull({ row }: { row: ReviewRow }) {
  const router = useRouter();
  const [key, setKey] = useState("");
  const [pending, setPending] = useState(false);
  return (
    <form
      className="flex min-w-0 flex-1 flex-col gap-1.5"
      onSubmit={(event) => {
        event.preventDefault();
        const issueKey = key.trim();
        if (!issueKey || pending) return;
        setPending(true);
        void linkReviewAction({
          repo: row.repo,
          number: row.number,
          title: row.title,
          url: row.url,
          state: row.state,
          authorLogin: row.authorLogin,
          issueKey,
        })
          .then(() => {
            setKey("");
            toast("Linked", `${row.repo} #${row.number} resolves ${issueKey}`);
            router.refresh();
          })
          .catch((error: unknown) => toast("Could not link", error instanceof Error ? error.message : "Could not link."))
          .finally(() => setPending(false));
      }}
    >
      <span className="text-muted-foreground">No linked issue</span>
      <input
        id="review-link"
        value={key}
        onChange={(event) => setKey(event.target.value)}
        placeholder="CLN-123"
        aria-label="Issue key"
        className="h-7 rounded-md border border-border bg-card px-2 text-[12px] text-foreground"
      />
    </form>
  );
}

function RailRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex min-h-8 items-start gap-3 py-1.5">
      <span className="w-20 shrink-0 pt-px text-[12px] text-muted-foreground">{label}</span>
      <span className="flex min-w-0 flex-1 items-center gap-1.5">{children}</span>
    </div>
  );
}
