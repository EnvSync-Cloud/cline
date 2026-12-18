"use client";

import { loadIssueDetailAction, loadIssueFeedAction } from "@/lib/actions";
import { displayIssueKey } from "@cline/config/constants";
import type { BoardIssue, BoardLabel, CycleItem, IssueDetail, IssueFeedItem, IssueProjectLink, IssueRelationRecord, IssueResourceRecord, IssueTimeEntryRecord, MemberItem, ProjectItem, TeamItem } from "@cline/db";
import type { EstimateScale } from "@cline/config/constants";
import { useParams, useRouter } from "next/navigation";
import { Paperclip, Timer } from "lucide-react";
import { useEffect, useState } from "react";
import { TOGGLE_DETAILS_EVENT } from "@/lib/shortcuts/events";
import { usePreferences } from "@/components/providers/preferences-provider";
import { IssueActivity } from "./issue-activity";
import { IssueCommentComposer } from "./issue-comment-composer";
import { IssueDescription } from "./issue-description";
import { IssueHeader } from "./issue-header";
import { IssueProperties } from "./issue-properties";
import { IssueTitle } from "./issue-title";
import { IssueTime } from "./issue-time";
import { ToolRunner } from "@/components/connectors/tool-runner";
import { Resources } from "./resources";
import { SubIssues } from "./sub-issues";

export function IssueView({
  detail,
  labels,
  teams,
  members,
  projects,
  cycles,
  embedded = false,
}: {
  detail: IssueDetail;
  labels: BoardLabel[];
  teams: TeamItem[];
  members: MemberItem[];
  projects: ProjectItem[];
  cycles: CycleItem[];
  embedded?: boolean;
}) {
  const router = useRouter();
  const params = useParams<{ key: string }>();
  const [issue, setIssue] = useState(detail.issue);
  const [scale, setScale] = useState<EstimateScale>(detail.estimateScale);
  const [parent, setParent] = useState(detail.parent);
  const [subIssues, setSubIssues] = useState(detail.subIssues);
  const [projectLinks, setProjectLinks] = useState<IssueProjectLink[]>(detail.projects);
  const [relations, setRelations] = useState<IssueRelationRecord[]>(detail.relations);
  const [resources, setResources] = useState<IssueResourceRecord[]>(detail.resources);
  const [time, setTime] = useState<IssueTimeEntryRecord[]>(detail.time);
  const [rollup, setRollup] = useState(detail.rollupSeconds);
  const [feed, setFeed] = useState<IssueFeedItem[]>(detail.feed);
  const [docs, setDocs] = useState(detail.docs ?? []);
  const [composer, setComposer] = useState<"subissues" | "resources" | "time" | null>(null);
  const [mcpOpen, setMcpOpen] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(true);

  function apply(next: IssueDetail) {
    setIssue(next.issue);
    setScale(next.estimateScale);
    setParent(next.parent);
    setSubIssues(next.subIssues);
    setProjectLinks(next.projects);
    setRelations(next.relations);
    setResources(next.resources);
    setTime(next.time);
    setRollup(next.rollupSeconds);
    setFeed(next.feed);
    setDocs(next.docs ?? []);
    const key = displayIssueKey(next.issue);
    const current = decodeURIComponent(String(params.key ?? ""));
    if (!embedded && current.toUpperCase() !== key.toUpperCase()) router.replace(`/issues/${key}`);
  }

  function refresh() {
    void loadIssueDetailAction(issue.id).then((next) => {
      if (next) apply(next);
    });
  }

  useEffect(() => {
    if (embedded) return;
    if (new URLSearchParams(window.location.search).get("mcp") === "1") setMcpOpen(true);
    function open() {
      setMcpOpen(true);
    }
    window.addEventListener("cline:run-mcp", open);
    return () => window.removeEventListener("cline:run-mcp", open);
  }, [embedded, issue.id]);

  // `]` toggles the right-hand details panel (see lib/shortcuts).
  useEffect(() => {
    if (embedded) return;
    const toggle = () => setDetailsOpen((value) => !value);
    window.addEventListener(TOGGLE_DETAILS_EVENT, toggle);
    return () => window.removeEventListener(TOGGLE_DETAILS_EVENT, toggle);
  }, [embedded]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      void loadIssueFeedAction(issue.id).then(setFeed).catch(() => undefined);
    }, 8000);
    return () => window.clearInterval(timer);
  }, [issue.id]);

  useEffect(() => {
    if (embedded) return;
    function onKey(event: KeyboardEvent) {
      // Radix calls preventDefault when an Escape press dismissed a popover or dialog, so do not also leave the page.
      if (event.key !== "Escape" || event.defaultPrevented) return;
      const target = event.target as HTMLElement | null;
      if (target?.closest("input, textarea, select, [contenteditable='true']")) return;
      if (document.querySelector("[role='dialog'], [data-radix-popper-content-wrapper]")) return;
      router.back();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [embedded, router]);

  function onIssue(next: BoardIssue) {
    setIssue(next);
    const key = displayIssueKey(next);
    const current = decodeURIComponent(String(params.key ?? ""));
    if (!embedded && current.toUpperCase() !== key.toUpperCase()) router.replace(`/issues/${key}`);
    void loadIssueFeedAction(next.id).then(setFeed).catch(() => undefined);
  }

  const { preferences } = usePreferences();
  const viewer = members.find((member) => member.id === preferences.userId);
  const viewerName = viewer?.name || viewer?.email || "You";

  function openComposer(next: "subissues" | "resources" | "time") {
    setComposer(next);
    window.setTimeout(() => document.getElementById(`issue-composer-${next}`)?.scrollIntoView({ block: "nearest", behavior: "smooth" }), 60);
  }

  return (
    <div data-issue-key={embedded ? undefined : displayIssueKey(issue)} className={embedded ? "" : "flex min-h-screen flex-col lg:h-screen lg:overflow-hidden"}>
      <IssueHeader issue={issue} embedded={embedded} onChange={onIssue} />
      {embedded ? null : <ToolRunner issueId={issue.id} open={mcpOpen} onOpenChange={setMcpOpen} />}
      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        <div className="min-w-0 flex-1 lg:overflow-y-auto">
          <div className="mx-auto max-w-[740px] px-10 py-10">
            <IssueTitle issue={issue} onChange={onIssue} />
            <div className="mt-3">
              <IssueDescription issue={issue} onChange={onIssue} />
            </div>
            <div className="mt-4 flex items-center gap-0.5">
              <button type="button" aria-label="Add link or resource" title="Add link or resource" onClick={() => openComposer("resources")} className="inline-flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-white/[0.06] hover:text-foreground">
                <Paperclip className="h-3.5 w-3.5" />
              </button>
              <button type="button" aria-label="Log time" title="Log time" onClick={() => openComposer("time")} className="inline-flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-white/[0.06] hover:text-foreground">
                <Timer className="h-3.5 w-3.5" />
              </button>
            </div>
            <SubIssues issue={issue} parent={parent} subIssues={subIssues} open={composer === "subissues"} onOpenChange={(value) => (value ? openComposer("subissues") : setComposer(null))} onRefresh={refresh} />
            <Resources issueId={issue.id} resources={resources} open={composer === "resources"} onOpenChange={(value) => (value ? openComposer("resources") : setComposer(null))} onRefresh={refresh} />
            <IssueTime issueId={issue.id} entries={time} rollupSeconds={rollup} open={composer === "time"} onOpenChange={(value) => (value ? openComposer("time") : setComposer(null))} onRefresh={refresh} />
            <hr className="my-8 border-0 border-t border-white/[0.06]" />
            <IssueActivity items={feed} viewerName={viewerName} />
            <IssueCommentComposer issueId={issue.id} onPosted={refresh} onAttach={() => openComposer("resources")} />
          </div>
        </div>
        {detailsOpen || embedded ? (
        <IssueProperties
          issue={issue}
          scale={scale}
          labels={labels}
          teams={teams}
          members={members}
          projects={projects}
          projectLinks={projectLinks}
          cycles={cycles}
          relations={relations}
          docs={docs}
          resources={resources}
          time={time}
          rollupSeconds={rollup}
          onLogTime={() => openComposer("time")}
          onAddResource={() => openComposer("resources")}
          onIssue={onIssue}
          onRefresh={refresh}
        />
        ) : null}
      </div>
    </div>
  );
}
