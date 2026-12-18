"use client";

import { addIssueResourceAction, createIssueAction, listIssueTemplatesAction, setIssueCycleAction, similarIssuesAction } from "@/lib/actions";
import type { RelationSuggestion } from "@/lib/relation-rank";
import { attachIssueRepoAction, loadNewIssueOptionsAction, type NewIssueOptions } from "@/lib/actions/new-issue";
import { useMarkdownImageUpload } from "@/lib/use-markdown-image-upload";
import { applyIssueTemplate } from "@cline/helpers/template";
import { displayIssueKey, ESTIMATE_CHOICES, estimateLabel, WORKFLOW_STATES, type WorkflowState } from "@cline/config/constants";
import type { IssueTemplateRecord } from "@cline/db";
import { Dialog, DialogContent, DialogDescription, DialogTitle, PriorityIcon, Switch, cn } from "@cline/ui";
import {
  ArrowRight,
  Box,
  Calendar,
  ChevronRight,
  CircleDashed,
  CircleUser,
  FileText,
  Github,
  Link2,
  Maximize2,
  Minimize2,
  MoreHorizontal,
  Paperclip,
  RefreshCcw,
  Tag,
  Triangle,
  X,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { Dot, MENU_ITEM, PillPopover, SearchList, TeamSquare } from "./new-issue-pickers";
import { StatusIcon, UserDot } from "./status-icon";

const PRIORITIES = ["none", "urgent", "high", "medium", "low"] as const;
const REPO_PATTERN = /^[^/\s]+\/[^/\s]+$/;

function titleCase(value: string) {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

function shortDate(value: string) {
  const date = new Date(`${value}T00:00:00`);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

function Section({ children }: { children: string }) {
  return <p className="px-2 pb-1 pt-1.5 text-[11px] font-medium text-muted-foreground">{children}</p>;
}

export function NewIssueDialog({
  open,
  onOpenChange,
  teamId: initialTeamId,
  boardId: initialBoardId,
  projectId: initialProjectId,
  cycleId: initialCycleId,
  state = "Backlog",
  actorName,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  teamId?: string | null;
  boardId?: string | null;
  projectId?: string | null;
  cycleId?: string | null;
  state?: WorkflowState;
  actorName: string;
}) {
  const router = useRouter();
  const titleRef = useRef<HTMLInputElement>(null);
  const bodyRef = useRef<HTMLTextAreaElement>(null);
  const [options, setOptions] = useState<NewIssueOptions | null>(null);
  const [templates, setTemplates] = useState<IssueTemplateRecord[]>([]);
  const [expanded, setExpanded] = useState(false);
  const [createMore, setCreateMore] = useState(false);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  // Pasted images need an owner id before the issue exists; this draft id only scopes the upload.
  const [draftOwnerId] = useState(() => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : "00000000-0000-4000-8000-" + Date.now().toString(16).padStart(12, "0").slice(-12)));
  const imageUpload = useMarkdownImageUpload({ areaRef: bodyRef, setValue: setDescription, ownerType: "issue", ownerId: draftOwnerId });
  const [teamId, setTeamId] = useState<string | null>(initialTeamId ?? null);
  const [repo, setRepo] = useState<string | null>(null);
  const [repoTouched, setRepoTouched] = useState(false);
  const [issueState, setIssueState] = useState<WorkflowState>(state);
  const [priority, setPriority] = useState<string>("none");
  const [assigneeId, setAssigneeId] = useState<string | null>(null);
  const [projectId, setProjectId] = useState<string | null>(initialProjectId ?? null);
  const [estimate, setEstimate] = useState<number | null>(null);
  const [labelIds, setLabelIds] = useState<string[]>([]);
  const [cycleId, setCycleId] = useState<string | null>(initialCycleId ?? null);
  const [dueDate, setDueDate] = useState("");
  const [links, setLinks] = useState<{ title: string; url: string }[]>([]);
  const [linkDraft, setLinkDraft] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ key: string; href: string } | null>(null);
  const [pending, setPending] = useState(false);
  const [similar, setSimilar] = useState<RelationSuggestion[]>([]);

  const team = options?.teams.find((item) => item.id === teamId) ?? null;
  const scale = team?.estimateScale ?? "none";
  const assignee = options?.members.find((item) => item.id === assigneeId) ?? null;
  const project = options?.projects.find((item) => item.id === projectId) ?? null;
  const cycle = options?.cycles.find((item) => item.id === cycleId) ?? null;
  const selectedLabels = (options?.labels ?? []).filter((item) => labelIds.includes(item.id));

  const teamProjects = useMemo(
    () => (options?.projects ?? []).filter((item) => !teamId || item.teamId === teamId || item.teamIds.includes(teamId) || (item.teamId == null && item.teamIds.length === 0)),
    [options, teamId],
  );
  const teamLabels = useMemo(() => (options?.labels ?? []).filter((item) => !item.teamId || item.teamId === teamId), [options, teamId]);
  const teamCycles = useMemo(() => (options?.cycles ?? []).filter((item) => !teamId || item.teamId === teamId || item.teamId == null), [options, teamId]);
  const teamRepos = useMemo(() => {
    const all = options?.repos ?? [];
    return [...all].sort((a, b) => Number(b.teamId === teamId) - Number(a.teamId === teamId) || a.fullName.localeCompare(b.fullName));
  }, [options, teamId]);

  // Load options + templates and reset the form each time the modal opens.
  useEffect(() => {
    if (!open) return;
    setIssueState(state);
    setProjectId(initialProjectId ?? null);
    setCycleId(initialCycleId ?? null);
    setRepoTouched(false);
    setRepo(null);
    setNotice(null);
    setError(null);
    let cancelled = false;
    void loadNewIssueOptionsAction()
      .then((next) => {
        if (cancelled) return;
        setOptions(next);
        setTeamId((current) => current ?? next.teams.find((item) => item.id === initialTeamId)?.id ?? next.teams.find((item) => item.key === "CLN")?.id ?? next.teams[0]?.id ?? null);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [open, state, initialProjectId, initialCycleId, initialTeamId]);

  useEffect(() => {
    if (!open) return;
    void listIssueTemplatesAction(teamId).then(setTemplates).catch(() => setTemplates([]));
  }, [open, teamId]);

  // Teams that have a linked repo preselect it, like Linear's `TEAM / repo` pill.
  useEffect(() => {
    if (repoTouched || !options || !teamId) return;
    const linked = options.repos.filter((item) => item.teamId === teamId);
    setRepo(linked.length === 1 ? (linked[0]?.fullName ?? null) : null);
  }, [options, teamId, repoTouched]);

  // Auto-growing description.
  useEffect(() => {
    const node = bodyRef.current;
    if (!node) return;
    node.style.height = "auto";
    node.style.height = `${Math.min(node.scrollHeight, expanded ? 460 : 260)}px`;
  }, [description, expanded, open]);

  function changeTeam(next: string) {
    if (next === teamId) return;
    setTeamId(next);
    setRepoTouched(false);
    setProjectId(null);
    setLabelIds([]);
    setCycleId(null);
    setEstimate(null);
  }

  function applyTemplate(template: IssueTemplateRecord) {
    const applied = applyIssueTemplate(template, { userName: actorName });
    setTitle(applied.title);
    setDescription(applied.description);
    if (WORKFLOW_STATES.includes(applied.defaults.state as WorkflowState)) setIssueState(applied.defaults.state as WorkflowState);
    if (applied.defaults.priority) setPriority(applied.defaults.priority);
    if (applied.defaults.estimate != null) setEstimate(applied.defaults.estimate);
    if (applied.defaults.assigneeId) setAssigneeId(applied.defaults.assigneeId);
    if (applied.defaults.projectId) setProjectId(applied.defaults.projectId);
    if (applied.dueDate) setDueDate(applied.dueDate);
    if (template.labelIds.length) setLabelIds(template.labelIds);
  }

  useEffect(() => {
    if (!open) {
      setSimilar([]);
      return;
    }
    const text = `${title}\n${description}`.trim();
    if (text.length < 12) {
      setSimilar([]);
      return;
    }
    let cancelled = false;
    const handle = window.setTimeout(() => {
      void similarIssuesAction(text)
        .then((rows) => {
          if (!cancelled) setSimilar(rows);
        })
        .catch(() => {
          if (!cancelled) setSimilar([]);
        });
    }, 280);
    return () => {
      cancelled = true;
      window.clearTimeout(handle);
    };
  }, [open, title, description]);

  function reset() {
    setTitle("");
    setDescription("");
    setSimilar([]);
    setPriority("none");
    setAssigneeId(null);
    setEstimate(null);
    setLabelIds([]);
    setCycleId(initialCycleId ?? null);
    setDueDate("");
    setLinks([]);
    setLinkDraft("");
    setIssueState(state);
    setProjectId(initialProjectId ?? null);
  }

  async function create() {
    if (!title.trim() || pending || imageUpload.uploading > 0) return;
    setPending(true);
    setError(null);
    try {
      const boardId = initialBoardId && teamId === initialTeamId ? initialBoardId : (options?.boards.find((item) => item.teamId === teamId)?.id ?? null);
      const issue = await createIssueAction({
        title: title.trim(),
        description: description.trim() || undefined,
        state: issueState,
        priority: priority === "none" ? null : priority,
        estimate,
        assigneeId,
        labelIds,
        dueDate: dueDate || null,
        teamId,
        boardId,
        projectId,
      });
      const followUps: Promise<unknown>[] = [];
      if (cycleId) followUps.push(setIssueCycleAction(issue.id, cycleId));
      if (repo) followUps.push(attachIssueRepoAction({ issueId: issue.id, fullName: repo, teamId }));
      for (const link of links) followUps.push(addIssueResourceAction({ issueId: issue.id, kind: "attachment", title: link.title, url: link.url }));
      const settled = await Promise.allSettled(followUps);
      const failed = settled.find((item) => item.status === "rejected") as PromiseRejectedResult | undefined;
      const key = displayIssueKey(issue);
      if (createMore) {
        reset();
        setNotice({ key, href: `/issues/${key}` });
        if (failed) setError(failed.reason instanceof Error ? failed.reason.message : "Created, but some details could not be saved");
        router.refresh();
        titleRef.current?.focus();
      } else {
        onOpenChange(false);
        reset();
        router.push(`/issues/${key}`);
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not create the issue");
    } finally {
      setPending(false);
    }
  }

  const stateLabel = issueState;
  const canCreate = title.trim().length > 0 && !pending && imageUpload.uploading === 0;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className={cn(
          "top-[12%] w-[calc(100vw-2rem)] gap-0 overflow-visible rounded-xl border-white/[0.1] bg-surface-raised p-0 shadow-2xl transition-[max-width] duration-150",
          expanded ? "max-w-[860px]" : "max-w-[680px]",
        )}
        onKeyDown={(event) => {
          if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
            event.preventDefault();
            void create();
          }
        }}
      >
        <DialogTitle className="sr-only">New issue</DialogTitle>
        <DialogDescription className="sr-only">Create a new issue, set its properties and optionally link a Git repository.</DialogDescription>

        {/* Header */}
        <div className="flex items-center justify-between gap-2 px-4 pb-1 pt-3">
          <div className="flex min-w-0 items-center gap-1.5">
            <div className="inline-flex h-7 items-center rounded-md border border-white/[0.08] bg-white/[0.04] text-[12px] font-medium">
              <PillPopover
                label="Team"
                bare
                active
                width="w-60"
                icon={team ? <TeamSquare team={team} /> : <CircleDashed className="h-3.5 w-3.5" />}
                value={team?.key ?? "Team"}
              >
                {(close) => (
                  <SearchList
                    placeholder="Switch team…"
                    items={options?.teams ?? []}
                    keyOf={(item) => item.id}
                    textOf={(item) => `${item.key} ${item.name}`}
                    isSelected={(item) => item.id === teamId}
                    onPick={(item) => {
                      changeTeam(item.id);
                      close();
                    }}
                    render={(item) => (
                      <>
                        <TeamSquare team={item} />
                        <span className="truncate">{item.name}</span>
                        <span className="ml-auto text-[11px] text-muted-foreground">{item.key}</span>
                      </>
                    )}
                  />
                )}
              </PillPopover>
              <span aria-hidden className="text-muted-foreground/50">
                /
              </span>
              <PillPopover
                label="Linked Git repository"
                bare
                active={Boolean(repo)}
                width="w-72"
                icon={<Github className="h-3.5 w-3.5" />}
                value={repo ? (repo.split("/")[1] ?? repo) : "Link repo"}
              >
                {(close) => (
                  <SearchList
                    placeholder="Search or type owner/name…"
                    items={teamRepos}
                    keyOf={(item) => item.id}
                    textOf={(item) => item.fullName}
                    isSelected={(item) => item.fullName === repo}
                    onPick={(item) => {
                      setRepo(item.fullName);
                      setRepoTouched(true);
                      close();
                    }}
                    render={(item) => (
                      <>
                        <Github className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                        <span className="truncate">{item.fullName}</span>
                      </>
                    )}
                    header={
                      repo ? (
                        <button
                          type="button"
                          className={cn(MENU_ITEM, "text-muted-foreground")}
                          onClick={() => {
                            setRepo(null);
                            setRepoTouched(true);
                            close();
                          }}
                        >
                          <X className="h-3.5 w-3.5" /> Unlink {repo}
                        </button>
                      ) : null
                    }
                    empty={
                      (options?.repos.length ?? 0) === 0 ? (
                        <Link href="/settings/integrations" onClick={() => onOpenChange(false)} className={cn(MENU_ITEM, "text-muted-foreground")}>
                          <Github className="h-3.5 w-3.5" />
                          <span className="min-w-0 flex-1 truncate">No connected repos — connect in Settings</span>
                          <ArrowRight className="h-3.5 w-3.5" />
                        </Link>
                      ) : (
                        <p className="px-2 py-2 text-[12px] text-muted-foreground">No matching repos</p>
                      )
                    }
                    footer={(query) => {
                      const typed = query.trim().replace(/^https?:\/\/github\.com\//, "");
                      if (!REPO_PATTERN.test(typed) || (options?.repos ?? []).some((item) => item.fullName === typed)) return null;
                      return (
                        <button
                          type="button"
                          className={MENU_ITEM}
                          onClick={() => {
                            setRepo(typed);
                            setRepoTouched(true);
                            close();
                          }}
                        >
                          <Github className="h-3.5 w-3.5 text-muted-foreground" />
                          <span className="truncate">Link {typed}</span>
                        </button>
                      );
                    }}
                  />
                )}
              </PillPopover>
            </div>
            <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground/60" aria-hidden />
            <span className="truncate text-[13px] text-foreground/90">New issue</span>
          </div>
          <div className="flex items-center gap-0.5">
            <button
              type="button"
              aria-label={expanded ? "Collapse" : "Expand"}
              title={expanded ? "Collapse" : "Expand"}
              onClick={() => setExpanded((value) => !value)}
              className="rounded-md p-1.5 text-muted-foreground hover:bg-white/[0.06] hover:text-foreground"
            >
              {expanded ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
            </button>
            <button type="button" aria-label="Close" title="Close" onClick={() => onOpenChange(false)} className="rounded-md p-1.5 text-muted-foreground hover:bg-white/[0.06] hover:text-foreground">
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="px-5 pb-3 pt-2">
          <input
            ref={titleRef}
            autoFocus
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            placeholder="Issue title"
            aria-label="Issue title"
            className="w-full bg-transparent text-[18px] font-medium text-foreground outline-none placeholder:text-muted-foreground/60"
          />
          <textarea
            ref={bodyRef}
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            {...imageUpload.handlers}
            placeholder="Add description..."
            aria-label="Description"
            rows={1}
            className={cn("mt-2 w-full resize-none bg-transparent text-[14px] leading-relaxed text-foreground/90 outline-none placeholder:text-muted-foreground/50", expanded ? "min-h-[240px]" : "min-h-[84px]")}
          />
          {similar.length > 0 ? (
            <div className="mt-3">
              <p className="text-[11px] font-medium text-muted-foreground">Similar issues</p>
              <ul className="mt-1 flex flex-col">
                {similar.map((item) => (
                  <li key={item.sourceId}>
                    <a href={item.href} target="_blank" rel="noreferrer" className="block truncate py-0.5 text-[13px] text-foreground/90 hover:underline">
                      {item.title}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>

        {/* Property pills */}
        <div className="flex flex-wrap items-center gap-1.5 px-4 pb-3">
          <PillPopover label="Status" active icon={<StatusIcon name={stateLabel} />} value={stateLabel}>
            {(close) => (
              <>
                <Section>Status</Section>
                {WORKFLOW_STATES.map((item) => (
                  <button
                    key={item}
                    type="button"
                    className={MENU_ITEM}
                    onClick={() => {
                      setIssueState(item);
                      close();
                    }}
                  >
                    <StatusIcon name={item} />
                    {item}
                  </button>
                ))}
              </>
            )}
          </PillPopover>

          <PillPopover
            label="Priority"
            active={priority !== "none"}
            icon={priority === "none" ? <MoreHorizontal className="h-3.5 w-3.5" /> : <PriorityIcon priority={priority} />}
            value={priority === "none" ? "Priority" : titleCase(priority)}
          >
            {(close) => (
              <>
                <Section>Priority</Section>
                {PRIORITIES.map((item) => (
                  <button
                    key={item}
                    type="button"
                    className={MENU_ITEM}
                    onClick={() => {
                      setPriority(item);
                      close();
                    }}
                  >
                    {item === "none" ? <MoreHorizontal className="h-3.5 w-3.5 text-muted-foreground" /> : <PriorityIcon priority={item} />}
                    {item === "none" ? "No priority" : titleCase(item)}
                  </button>
                ))}
              </>
            )}
          </PillPopover>

          <PillPopover
            label="Assignee"
            active={Boolean(assignee)}
            width="w-60"
            icon={assignee ? <UserDot name={assignee.name || assignee.email} /> : <CircleUser className="h-3.5 w-3.5" />}
            value={assignee ? assignee.name || assignee.email : "Assignee"}
          >
            {(close) => (
              <SearchList
                placeholder="Assign to…"
                items={options?.members ?? []}
                keyOf={(item) => item.id}
                textOf={(item) => `${item.name ?? ""} ${item.email}`}
                isSelected={(item) => item.id === assigneeId}
                onPick={(item) => {
                  setAssigneeId(item.id);
                  close();
                }}
                header={
                  <button
                    type="button"
                    className={cn(MENU_ITEM, "text-muted-foreground")}
                    onClick={() => {
                      setAssigneeId(null);
                      close();
                    }}
                  >
                    <CircleUser className="h-3.5 w-3.5" /> No assignee
                  </button>
                }
                render={(item) => (
                  <>
                    <UserDot name={item.name || item.email} />
                    <span className="truncate">{item.name || item.email}</span>
                  </>
                )}
              />
            )}
          </PillPopover>

          <PillPopover label="Project" active={Boolean(project)} width="w-60" icon={<Box className="h-3.5 w-3.5" />} value={project?.name ?? "Project"}>
            {(close) => (
              <SearchList
                placeholder="Add to project…"
                items={teamProjects}
                keyOf={(item) => item.id}
                textOf={(item) => item.name}
                isSelected={(item) => item.id === projectId}
                onPick={(item) => {
                  setProjectId(item.id);
                  close();
                }}
                header={
                  <button
                    type="button"
                    className={cn(MENU_ITEM, "text-muted-foreground")}
                    onClick={() => {
                      setProjectId(null);
                      close();
                    }}
                  >
                    <Box className="h-3.5 w-3.5" /> No project
                  </button>
                }
                render={(item) => (
                  <>
                    <Box className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                    <span className="truncate">{item.name}</span>
                  </>
                )}
              />
            )}
          </PillPopover>

          <PillPopover label="Estimate" active={estimate != null} width="w-44" icon={<Triangle className="h-3.5 w-3.5" />} value={estimate != null ? estimateLabel(scale, estimate) : "Estimate"}>
            {(close) =>
              scale === "none" ? (
                <p className="px-2 py-2 text-[12px] text-muted-foreground">Estimates are off for {team?.key ?? "this team"}.</p>
              ) : (
                <>
                  <Section>Estimate</Section>
                  <button
                    type="button"
                    className={cn(MENU_ITEM, "text-muted-foreground")}
                    onClick={() => {
                      setEstimate(null);
                      close();
                    }}
                  >
                    No estimate
                  </button>
                  {ESTIMATE_CHOICES[scale].map((choice) => (
                    <button
                      key={choice.value}
                      type="button"
                      className={MENU_ITEM}
                      onClick={() => {
                        setEstimate(choice.value);
                        close();
                      }}
                    >
                      <Triangle className="h-3.5 w-3.5 text-muted-foreground" />
                      {choice.label}
                    </button>
                  ))}
                </>
              )
            }
          </PillPopover>

          <PillPopover
            label="Labels"
            active={selectedLabels.length > 0}
            width="w-60"
            icon={selectedLabels[0] ? <Dot color={selectedLabels[0].color} /> : <Tag className="h-3.5 w-3.5" />}
            value={selectedLabels.length === 0 ? "Labels" : selectedLabels.length === 1 ? selectedLabels[0]?.name : `${selectedLabels[0]?.name} +${selectedLabels.length - 1}`}
          >
            {() => (
              <SearchList
                placeholder="Add labels…"
                items={teamLabels}
                keyOf={(item) => item.id}
                textOf={(item) => item.name}
                isSelected={(item) => labelIds.includes(item.id)}
                onPick={(item) => setLabelIds((current) => (current.includes(item.id) ? current.filter((id) => id !== item.id) : [...current, item.id]))}
                empty={<p className="px-2 py-2 text-[12px] text-muted-foreground">No labels yet</p>}
                render={(item) => (
                  <>
                    <Dot color={item.color} />
                    <span className="truncate">{item.name}</span>
                  </>
                )}
              />
            )}
          </PillPopover>

          {cycle ? (
            <PillPopover label="Cycle" active width="w-56" icon={<RefreshCcw className="h-3.5 w-3.5" />} value={cycle.name}>
              {(close) => <CycleList cycles={teamCycles} value={cycleId} onPick={(next) => { setCycleId(next); close(); }} />}
            </PillPopover>
          ) : null}
          {dueDate ? (
            <PillPopover label="Due date" active width="w-52" icon={<Calendar className="h-3.5 w-3.5" />} value={shortDate(dueDate)}>
              {(close) => <DueDate value={dueDate} onChange={(next) => { setDueDate(next); close(); }} />}
            </PillPopover>
          ) : null}

          <OverflowMenu
            templates={templates}
            cycles={teamCycles}
            cycleId={cycleId}
            dueDate={dueDate}
            onCycle={setCycleId}
            onDue={setDueDate}
            onTemplate={applyTemplate}
          />
        </div>

        {imageUpload.uploading > 0 ? <p className="px-5 pb-2 text-[12px] text-muted-foreground">Uploading image…</p> : null}
        {error || imageUpload.error ? <p className="px-5 pb-2 text-[12px] text-red-400">{error ?? imageUpload.error}</p> : null}

        {/* Footer */}
        <div className="flex items-center justify-between gap-3 border-t border-white/[0.07] px-4 py-2.5">
          <div className="flex min-w-0 items-center gap-2">
            <PillPopover
              label="Attach link"
              active={links.length > 0}
              width="w-72"
              icon={<Paperclip className="h-3.5 w-3.5" />}
              value={links.length > 0 ? String(links.length) : undefined}
            >
              {() => (
                <div className="p-1">
                  <Section>Attach a link</Section>
                  <form
                    className="flex items-center gap-1.5 px-1 pb-1"
                    onSubmit={(event) => {
                      event.preventDefault();
                      const url = linkDraft.trim();
                      if (!url) return;
                      setLinks((current) => [...current, { title: url.replace(/^https?:\/\//, "").slice(0, 60), url: /^https?:\/\//.test(url) ? url : `https://${url}` }]);
                      setLinkDraft("");
                    }}
                  >
                    <input
                      autoFocus
                      value={linkDraft}
                      onChange={(event) => setLinkDraft(event.target.value)}
                      placeholder="Paste a URL and press Enter"
                      className="h-7 w-full rounded-md border border-white/[0.08] bg-white/[0.04] px-2 text-[12px] outline-none placeholder:text-muted-foreground/70 focus:border-[#5e6ad2]"
                    />
                  </form>
                  {links.map((link, index) => (
                    <div key={`${link.url}-${index}`} className="flex items-center gap-2 rounded-md px-2 py-1 text-[12px] hover:bg-white/[0.05]">
                      <Link2 className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                      <span className="min-w-0 flex-1 truncate">{link.title}</span>
                      <button type="button" aria-label="Remove link" onClick={() => setLinks((current) => current.filter((_, at) => at !== index))} className="text-muted-foreground hover:text-foreground">
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </PillPopover>
            {notice ? (
              <Link href={notice.href} onClick={() => onOpenChange(false)} className="truncate text-[12px] text-muted-foreground hover:text-foreground">
                Created <span className="text-foreground/90">{notice.key}</span>
              </Link>
            ) : null}
          </div>
          <div className="flex items-center gap-3">
            <label className="flex cursor-pointer items-center gap-2 text-[12px] text-muted-foreground">
              Create more
              <Switch checked={createMore} onCheckedChange={setCreateMore} label="Create more" />
            </label>
            <button
              type="button"
              disabled={!canCreate}
              onClick={() => void create()}
              className="h-7 rounded-md bg-[#5e6ad2] px-3 text-[13px] font-medium text-white transition-colors hover:bg-[#6c78e0] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {pending ? "Creating…" : "Create issue"}
            </button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function CycleList({ cycles, value, onPick }: { cycles: { id: string; name: string; status: string }[]; value: string | null; onPick: (id: string | null) => void }) {
  return (
    <SearchList
      placeholder="Set cycle…"
      items={cycles}
      keyOf={(item) => item.id}
      textOf={(item) => item.name}
      isSelected={(item) => item.id === value}
      onPick={(item) => onPick(item.id)}
      header={
        <button type="button" className={cn(MENU_ITEM, "text-muted-foreground")} onClick={() => onPick(null)}>
          <RefreshCcw className="h-3.5 w-3.5" /> No cycle
        </button>
      }
      render={(item) => (
        <>
          <RefreshCcw className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
          <span className="truncate">{item.name}</span>
          <span className="ml-auto text-[11px] capitalize text-muted-foreground">{item.status}</span>
        </>
      )}
    />
  );
}

function DueDate({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return (
    <div className="p-1">
      <Section>Due date</Section>
      <input
        type="date"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="h-8 w-full rounded-md border border-white/[0.08] bg-white/[0.04] px-2 text-[12px] [color-scheme:dark] outline-none focus:border-[#5e6ad2]"
      />
      {value ? (
        <button type="button" className={cn(MENU_ITEM, "mt-1 text-muted-foreground")} onClick={() => onChange("")}>
          <X className="h-3.5 w-3.5" /> Clear due date
        </button>
      ) : null}
    </div>
  );
}

function OverflowMenu({
  templates,
  cycles,
  cycleId,
  dueDate,
  onCycle,
  onDue,
  onTemplate,
}: {
  templates: IssueTemplateRecord[];
  cycles: { id: string; name: string; status: string }[];
  cycleId: string | null;
  dueDate: string;
  onCycle: (id: string | null) => void;
  onDue: (value: string) => void;
  onTemplate: (template: IssueTemplateRecord) => void;
}) {
  const [view, setView] = useState<"root" | "cycle" | "due" | "template">("root");
  return (
    <PillPopover label="More" active icon={<MoreHorizontal className="h-3.5 w-3.5" />} width="w-56">
      {(close) => {
        const back = (
          <button type="button" className={cn(MENU_ITEM, "text-muted-foreground")} onClick={() => setView("root")}>
            <ChevronRight className="h-3.5 w-3.5 rotate-180" /> Back
          </button>
        );
        if (view === "cycle")
          return (
            <>
              {back}
              <CycleList cycles={cycles} value={cycleId} onPick={(id) => { onCycle(id); setView("root"); close(); }} />
            </>
          );
        if (view === "due")
          return (
            <>
              {back}
              <DueDate value={dueDate} onChange={(next) => { onDue(next); setView("root"); close(); }} />
            </>
          );
        if (view === "template")
          return (
            <>
              {back}
              <div className="max-h-[260px] overflow-y-auto">
                {templates.length === 0 ? <p className="px-2 py-2 text-[12px] text-muted-foreground">No templates for this team</p> : null}
                {templates.map((item) => (
                  <button key={item.id} type="button" className={MENU_ITEM} onClick={() => { onTemplate(item); setView("root"); close(); }}>
                    <FileText className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                    <span className="truncate">{item.name}</span>
                    {item.teamKey ? <span className="ml-auto text-[11px] text-muted-foreground">{item.teamKey}</span> : null}
                  </button>
                ))}
              </div>
            </>
          );
        return (
          <>
            <button type="button" className={MENU_ITEM} onClick={() => setView("cycle")}>
              <RefreshCcw className="h-3.5 w-3.5 text-muted-foreground" /> Cycle
              <ChevronRight className="ml-auto h-3.5 w-3.5 text-muted-foreground" />
            </button>
            <button type="button" className={MENU_ITEM} onClick={() => setView("due")}>
              <Calendar className="h-3.5 w-3.5 text-muted-foreground" /> Due date
              <ChevronRight className="ml-auto h-3.5 w-3.5 text-muted-foreground" />
            </button>
            <button type="button" className={MENU_ITEM} onClick={() => setView("template")}>
              <FileText className="h-3.5 w-3.5 text-muted-foreground" /> Template
              <ChevronRight className="ml-auto h-3.5 w-3.5 text-muted-foreground" />
            </button>
          </>
        );
      }}
    </PillPopover>
  );
}
