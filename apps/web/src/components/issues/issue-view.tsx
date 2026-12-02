"use client";

import { loadIssueDetailAction, loadIssueFeedAction } from "@/lib/actions";
import { displayIssueKey } from "@cline/config/constants";
import type { BoardIssue, BoardLabel, CycleItem, IssueDetail, IssueFeedItem, IssueProjectLink, IssueRelationRecord, IssueResourceRecord, IssueTimeEntryRecord, MemberItem, ProjectItem, TeamItem } from "@cline/db";
import type { EstimateScale } from "@cline/config/constants";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { IssueActivity } from "./issue-activity";
import { IssueCommentComposer } from "./issue-comment-composer";
import { IssueDescription } from "./issue-description";
import { IssueHeader } from "./issue-header";
import { IssueProperties } from "./issue-properties";
import { IssueTime } from "./issue-time";
import { Relations } from "./relations";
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
    const timer = window.setInterval(() => {
      void loadIssueFeedAction(issue.id).then(setFeed).catch(() => undefined);
    }, 8000);
    return () => window.clearInterval(timer);
  }, [issue.id]);

  useEffect(() => {
    if (embedded) return;
    function onKey(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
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

  return (
    <div className={embedded ? "" : "min-h-screen"}>
      <IssueHeader issue={issue} embedded={embedded} onChange={onIssue} />
      <div className="grid lg:grid-cols-[minmax(0,1fr)_300px]">
        <div className="px-6 py-6">
          <IssueDescription issue={issue} onChange={onIssue} />
          <SubIssues issue={issue} parent={parent} subIssues={subIssues} onRefresh={refresh} />
          <Relations issueId={issue.id} relations={relations} onRefresh={refresh} />
          <Resources issueId={issue.id} resources={resources} onRefresh={refresh} />
          <IssueTime issueId={issue.id} entries={time} rollupSeconds={rollup} onRefresh={refresh} />
          <IssueActivity items={feed} />
          <IssueCommentComposer issueId={issue.id} onPosted={refresh} />
        </div>
        <IssueProperties
          issue={issue}
          scale={scale}
          labels={labels}
          teams={teams}
          members={members}
          projects={projects}
          projectLinks={projectLinks}
          cycles={cycles}
          onIssue={onIssue}
          onRefresh={refresh}
        />
      </div>
    </div>
  );
}
