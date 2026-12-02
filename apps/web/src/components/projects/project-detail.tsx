"use client";

import { assignWorkflowAction, createDocAction, setProjectLabelsAction, setProjectStatusAction, setProjectTeamsAction, updateProjectAction } from "@/lib/actions";
import type { LabelRecord, ProjectDetail, ProjectStatusRecord } from "@cline/db";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger, Emoji, Popover, PopoverContent, PopoverTrigger, cn, toast } from "@cline/ui";
import { Activity, Box, CalendarDays, Check, ChevronDown, CircleDot, FileText, Link2, MoreHorizontal, PanelRight, Plus, Tag, UserPlus, UserRound, Users } from "lucide-react";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { Crumb, CrumbSep, IconButton, Initials, PillTab, SubHeader, TopBar, formatLinearDate } from "@/components/linear/chrome";
import { DiamondGlyph, HEALTH_LABEL, HealthGlyph, MiniSparkline, PRIORITY_LABEL, PriorityGlyph, ProjectGlyph, StatusRing } from "@/components/linear/glyphs";
import { Picker } from "@/components/linear/picker";
import { ProjectActivity } from "./project-activity";
import { ProjectIconPicker } from "./project-icon-picker";
import { ProjectMilestones, type MilestoneStats } from "./project-milestones";
import { MentionText } from "@/components/mentions/mention-text";
import { ProjectUpdateButton } from "./project-update-dialog";
import { useProjectRunner } from "./use-project-runner";

export type ProjectTeamOption = { id: string; name: string; key: string; color: string; icon: string | null; issueCount: number };
export type ProjectMemberOption = { id: string; name: string | null; email: string; avatarUrl: string | null; teamIds: string[] };
export type ProjectActivityEvent = { id: string; actorId: string | null; action: string; entityId: string | null; metadata: Record<string, unknown>; createdAt: string };
export type ProjectDocLink = { id: string; title: string; icon: string | null; updatedAt: string };

export type MilestoneStatsMap = MilestoneStats;

const PRIORITY_ORDER = ["none", "urgent", "high", "medium", "low"];

/** Linear property pill: surface-raised fill, line hairline, 28px tall. */
const pillClass =
  "inline-flex h-7 items-center gap-1.5 rounded-full border border-line bg-surface-raised px-2.5 text-[12px] text-foreground/90 transition-colors hover:bg-surface-hover data-[state=open]:bg-surface-hover [&_svg]:shrink-0";
const menuContent = "w-56 rounded-lg border border-line-strong bg-surface-overlay p-1 text-[13px] shadow-xl shadow-black/40";
const menuItem = "h-8 gap-2 rounded-md px-2 text-[13px] focus:bg-white/[0.06] [&_svg]:h-3.5 [&_svg]:w-3.5 [&_svg]:text-muted-foreground";
const menuSep = "my-1 bg-line";

function relativeTime(value: string): string {
  const diff = Date.now() - new Date(value).getTime();
  if (!Number.isFinite(diff)) return "";
  const minutes = Math.floor(diff / 60000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days}d ago`;
  return formatLinearDate(value);
}

export function ProjectDetailView({
  tab,
  project,
  statuses,
  teams,
  members,
  labels,
  workflows,
  docs,
  activity,
  milestoneStats,
  viewerId,
  isAdmin,
}: {
  tab: "overview" | "activity";
  project: ProjectDetail;
  statuses: ProjectStatusRecord[];
  teams: ProjectTeamOption[];
  members: ProjectMemberOption[];
  labels: LabelRecord[];
  workflows: { id: string; name: string }[];
  docs: ProjectDocLink[];
  activity: ProjectActivityEvent[];
  milestoneStats: MilestoneStats;
  viewerId: string;
  isAdmin: boolean;
}) {
  const { run } = useProjectRunner();
  const [panel, setPanel] = useState(false);
  const base = `/projects/${project.id}`;
  const team = teams.find((item) => project.teamIds.includes(item.id)) ?? null;
  const projectsHref = team ? `/teams/${team.key}/projects` : "/projects";

  function copyLink() {
    void navigator.clipboard?.writeText(`${window.location.origin}${base}`);
    toast("Link copied");
  }

  return (
    <section className="flex min-h-full flex-col">
      <TopBar
        actions={
          <IconButton label="Copy link" onClick={copyLink}>
            <Link2 />
          </IconButton>
        }
      >
        {team ? (
          <>
            <Crumb href={projectsHref}>
              {team.icon ? <Emoji value={team.icon} className="text-[13px] leading-none" /> : <span className="h-3 w-3 rounded-[3px]" style={{ background: team.color }} />}
              {team.name}
            </Crumb>
            <CrumbSep />
          </>
        ) : null}
        <Crumb href={projectsHref}>Projects</Crumb>
        <CrumbSep />
        <Crumb current>
          <ProjectGlyph icon={project.icon} color={project.color} />
          {project.name}
        </Crumb>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button type="button" aria-label="Project actions" className="ml-0.5 inline-flex h-6 w-6 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-white/[0.07] hover:text-foreground data-[state=open]:bg-white/[0.07] data-[state=open]:text-foreground">
              <MoreHorizontal className="h-3.5 w-3.5" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className={menuContent}>
            <DropdownMenuItem className={menuItem} onSelect={copyLink}>
              <Link2 />
              Copy link
            </DropdownMenuItem>
            <DropdownMenuItem
              className={menuItem}
              onSelect={() => {
                void navigator.clipboard?.writeText(project.id);
                toast("Project ID copied");
              }}
            >
              <CircleDot />
              Copy project ID
            </DropdownMenuItem>
            <DropdownMenuSeparator className={menuSep} />
            <DropdownMenuItem asChild className={menuItem}>
              <Link href={`${base}?tab=activity`}>
                <Activity />
                Updates &amp; activity
              </Link>
            </DropdownMenuItem>
            <DropdownMenuItem asChild className={menuItem}>
              <Link href={`/?project=${project.id}`}>
                <Box />
                Issues
              </Link>
            </DropdownMenuItem>
            <DropdownMenuItem asChild className={menuItem}>
              <Link href={`${base}/docs`}>
                <FileText />
                Documents
              </Link>
            </DropdownMenuItem>
            <DropdownMenuSeparator className={menuSep} />
            <DropdownMenuItem className={menuItem} onSelect={() => void run(() => updateProjectAction({ id: project.id, publicOnRoadmap: !project.publicOnRoadmap }))}>
              <Check className={cn(!project.publicOnRoadmap && "opacity-0")} />
              Show on public roadmap
            </DropdownMenuItem>
            {isAdmin && workflows.length > 0 ? (
              <>
                <DropdownMenuSeparator className={menuSep} />
                {workflows.map((workflow) => (
                  <DropdownMenuItem key={workflow.id} className={menuItem} onSelect={() => void run(() => assignWorkflowAction({ workflowId: workflow.id, projectId: project.id }))}>
                    <Check className={cn(project.workflowId !== workflow.id && "opacity-0")} />
                    Use workflow: {workflow.name}
                  </DropdownMenuItem>
                ))}
              </>
            ) : null}
          </DropdownMenuContent>
        </DropdownMenu>
      </TopBar>
      <SubHeader
        actions={
          <IconButton label="Toggle details" onClick={() => setPanel((value) => !value)} className={panel ? "bg-accent text-foreground" : undefined}>
            <PanelRight />
          </IconButton>
        }
      >
        <PillTab href={base} active={tab === "overview"}>
          Overview
        </PillTab>
        <PillTab href={`${base}?tab=activity`} active={tab === "activity"}>
          Activity
        </PillTab>
        <PillTab href={`/?project=${project.id}`}>
          <Box className="h-3.5 w-3.5" />
          Issues
        </PillTab>
        <PillTab href={`/announcements?scope=project&project=${project.id}`}>Announcements</PillTab>
      </SubHeader>
      <div className="flex min-h-0 flex-1">
        <div className="min-w-0 flex-1 overflow-y-auto">
          {tab === "overview" ? (
            <Overview project={project} statuses={statuses} teams={teams} members={members} labels={labels} docs={docs} milestoneStats={milestoneStats} />
          ) : (
            <ProjectActivity project={project} statuses={statuses} members={members} activity={activity} viewerId={viewerId} />
          )}
        </div>
        {panel ? <DetailsRail project={project} labels={labels} /> : null}
      </div>
    </section>
  );
}

function Overview({
  project,
  statuses,
  teams,
  members,
  labels,
  docs,
  milestoneStats,
}: {
  project: ProjectDetail;
  statuses: ProjectStatusRecord[];
  teams: ProjectTeamOption[];
  members: ProjectMemberOption[];
  labels: LabelRecord[];
  docs: ProjectDocLink[];
  milestoneStats: MilestoneStats;
}) {
  const { run, router } = useProjectRunner();
  const [name, setName] = useState(project.name);
  const [summary, setSummary] = useState(project.summary);
  const latest = project.updates[0];
  const descriptionDoc = docs.find((doc) => doc.title === "Description") ?? null;
  const resourceDocs = docs.filter((doc) => doc !== descriptionDoc);

  return (
    <div className="mx-auto w-full max-w-[740px] px-6 pb-24 py-8 text-[13px]">
      <ProjectIconPicker projectId={project.id} icon={project.icon} color={project.color} />
      <input
        value={name}
        onChange={(event) => setName(event.target.value)}
        onBlur={() => {
          if (name.trim() && name !== project.name) void run(() => updateProjectAction({ id: project.id, name }));
          else if (!name.trim()) setName(project.name);
        }}
        onKeyDown={(event) => event.key === "Enter" && event.currentTarget.blur()}
        aria-label="Project name"
        className="mt-4 w-full bg-transparent text-[22px] font-semibold leading-tight tracking-[-0.01em] outline-none"
      />
      <textarea
        value={summary}
        onChange={(event) => setSummary(event.target.value)}
        onBlur={() => {
          if (summary !== project.summary) void run(() => updateProjectAction({ id: project.id, summary }));
        }}
        rows={1}
        placeholder="Add a short summary..."
        aria-label="Summary"
        className="mt-1.5 w-full resize-none bg-transparent text-[14px] leading-relaxed text-muted-foreground outline-none [field-sizing:content] placeholder:text-muted-foreground/60"
      />
      <PropertyPills project={project} statuses={statuses} teams={teams} members={members} labels={labels} />

      {resourceDocs.length > 0 ? (
        <Collapsible title="Resources" className="mt-8">
          <div className="flex flex-wrap items-center gap-1.5">
            {resourceDocs.map((doc) => (
              <Link key={doc.id} href={`/docs/${doc.id}`} className="inline-flex h-7 max-w-[260px] items-center gap-1.5 rounded-md border border-line bg-surface-raised px-2 text-[12px] hover:bg-surface-hover">
                {doc.icon ? <Emoji value={doc.icon} className="text-[12px] leading-none" /> : <FileText className="h-3.5 w-3.5 text-muted-foreground" />}
                <span className="truncate">{doc.title || "Untitled"}</span>
              </Link>
            ))}
          </div>
        </Collapsible>
      ) : null}

      <div className="mt-8 rounded-xl border border-line bg-surface-panel p-4">
        <div className="flex items-center justify-between">
          <span className="text-[12px] text-muted-foreground">Latest update</span>
          <ProjectUpdateButton projectId={project.id} currentHealth={project.health} />
        </div>
        {latest ? (
          <>
            <div className="mt-3 flex items-center gap-2 text-[12px] text-muted-foreground">
              <span
                className={cn(
                  "inline-flex h-6 items-center gap-1.5 rounded-full border px-2 font-medium",
                  latest.health === "on_track" && "border-[#4cb782]/30 bg-[#4cb782]/10 text-[#4cb782]",
                  latest.health === "at_risk" && "border-[#f2c94c]/30 bg-[#f2c94c]/10 text-[#f2c94c]",
                  latest.health === "off_track" && "border-[#eb5757]/30 bg-[#eb5757]/10 text-[#eb5757]",
                  !["on_track", "at_risk", "off_track"].includes(latest.health) && "border-line text-foreground/90",
                )}
              >
                <HealthGlyph health={latest.health} size={13} />
                {HEALTH_LABEL[latest.health] ?? latest.health}
              </span>
              <Initials name={latest.authorName} size={18} />
              <span className="text-foreground/90">{latest.authorName || "Someone"}</span>
              <span title={formatLinearDate(latest.createdAt)}>{relativeTime(latest.createdAt)}</span>
              <Link href={`/projects/${project.id}?tab=activity`} className="ml-auto transition-colors hover:text-foreground">
                All updates
              </Link>
            </div>
            <p className="mt-3 whitespace-pre-wrap text-[13px] leading-relaxed text-foreground/90">
              <MentionText text={latest.bodyMd} />
            </p>
          </>
        ) : (
          <div className="mt-3 flex flex-col items-start gap-1">
            <p className="text-[13px] text-foreground/90">No project updates yet</p>
            <p className="text-[12px] text-muted-foreground">Post an update to share health and progress with the team.</p>
          </div>
        )}
      </div>

      <section className="mt-10">
        <h2 className="text-[13px] font-medium text-muted-foreground">Description</h2>
        {descriptionDoc ? (
          <Link href={`/docs/${descriptionDoc.id}`} className="mt-2 inline-flex h-8 items-center gap-2 rounded-md px-1.5 text-[13px] text-foreground/90 hover:bg-white/[0.05]">
            <FileText className="h-3.5 w-3.5 text-muted-foreground" />
            Open project description
          </Link>
        ) : (
          <button
            type="button"
            className="mt-2 block w-full rounded-md px-1.5 py-1.5 text-left text-[13px] text-muted-foreground/70 transition-colors hover:bg-white/[0.04] hover:text-muted-foreground"
            onClick={() =>
              void run(async () => {
                const doc = await createDocAction("Description", null, null, { teamId: project.teamId, projectId: project.id });
                router.push(`/docs/${doc.id}`);
              })
            }
          >
            Add description...
          </button>
        )}
      </section>

      <ProjectMilestones projectId={project.id} milestones={project.milestones} stats={milestoneStats} />
    </div>
  );
}

function PropertyPills({
  project,
  statuses,
  teams,
  members,
  labels,
}: {
  project: ProjectDetail;
  statuses: ProjectStatusRecord[];
  teams: ProjectTeamOption[];
  members: ProjectMemberOption[];
  labels: LabelRecord[];
}) {
  const { run } = useProjectRunner();
  const status = statuses.find((item) => item.id === project.statusId);
  const lead = members.find((member) => member.id === project.leadId);
  const teamMembers = members.filter((member) => member.teamIds.some((id) => project.teamIds.includes(id)));
  const others = members.filter((member) => !teamMembers.includes(member));
  const projectTeams = teams.filter((team) => project.teamIds.includes(team.id));
  const projectLabels = labels.filter((label) => project.labelIds.includes(label.id));
  const userOption = (member: ProjectMemberOption) => ({ id: member.id, label: member.name || member.email, icon: <Initials name={member.name || member.email} url={member.avatarUrl} size={16} />, keywords: [member.email] });

  return (
    <div className="mt-6 flex flex-wrap items-center gap-1.5">
      <Picker
        trigger={
          <button type="button" className={pillClass}>
            <StatusRing category={status?.category ?? project.status} percent={project.percentComplete} />
            {status?.name ?? project.statusName ?? "Status"}
          </button>
        }
        placeholder="Change project status..."
        selected={project.statusId ? [project.statusId] : []}
        groups={[{ options: statuses.map((item) => ({ id: item.id, label: item.name, icon: <StatusRing category={item.category} percent={item.category === "started" ? 50 : 0} /> })) }]}
        onSelect={(id) => void run(() => setProjectStatusAction(project.id, id))}
      />
      <Picker
        trigger={
          <button type="button" className={pillClass}>
            <PriorityGlyph priority={project.priority} />
            {project.priority === "none" ? "Priority" : PRIORITY_LABEL[project.priority]}
          </button>
        }
        placeholder="Set priority to..."
        shortcut="P then P"
        selected={[project.priority]}
        groups={[{ options: PRIORITY_ORDER.map((item) => ({ id: item, label: PRIORITY_LABEL[item] ?? item, icon: <PriorityGlyph priority={item} /> })) }]}
        onSelect={(id) => void run(() => updateProjectAction({ id: project.id, priority: id }))}
      />
      <Picker
        width={280}
        trigger={
          <button type="button" className={pillClass}>
            {lead ? <Initials name={lead.name || lead.email} url={lead.avatarUrl} size={16} /> : <UserRound className="h-3.5 w-3.5 text-muted-foreground" />}
            <span className={lead ? "" : "text-muted-foreground"}>{lead ? lead.name || lead.email : "Lead"}</span>
          </button>
        }
        placeholder="Set lead..."
        shortcut="P then A"
        selected={[project.leadId ?? "none"]}
        groups={[
          { options: [{ id: "none", label: "No lead", icon: <UserRound className="h-3.5 w-3.5" /> }] },
          ...(teamMembers.length > 0 ? [{ heading: "Users from the project team", options: teamMembers.map(userOption) }] : []),
          ...(others.length > 0 ? [{ heading: teamMembers.length > 0 ? "Other users" : "Users", options: others.map(userOption) }] : []),
        ]}
        onSelect={(id) => void run(() => updateProjectAction({ id: project.id, leadId: id === "none" ? null : id }))}
        footer={
          <div className="border-t border-border/70 p-1">
            <p className="px-2 py-1.5 text-[11px] font-medium text-muted-foreground">New user</p>
            <Link href="/settings/administration/members" className="flex h-8 items-center gap-2 rounded-sm px-2 text-[13px] hover:bg-accent">
              <UserPlus className="h-3.5 w-3.5 text-muted-foreground" />
              Invite and add...
            </Link>
          </div>
        }
      />
      <Popover>
        <PopoverTrigger asChild>
          <button type="button" className={pillClass}>
            <Users className="h-3.5 w-3.5 text-muted-foreground" />
            {teamMembers.length} {teamMembers.length === 1 ? "member" : "members"}
          </button>
        </PopoverTrigger>
        <PopoverContent align="start" className="w-[260px] rounded-lg border border-line-strong bg-surface-overlay p-1 text-[13px]">
          <p className="px-2 py-1.5 text-[11px] font-medium text-muted-foreground">Members of the project teams</p>
          {teamMembers.length === 0 ? <p className="px-2 py-2 text-[12px] text-muted-foreground">No members yet</p> : null}
          <div className="max-h-64 overflow-y-auto">
            {teamMembers.map((member) => (
              <div key={member.id} className="flex h-8 items-center gap-2 rounded-md px-2">
                <Initials name={member.name || member.email} url={member.avatarUrl} size={16} />
                <span className="min-w-0 flex-1 truncate">{member.name || member.email}</span>
              </div>
            ))}
          </div>
        </PopoverContent>
      </Popover>
      <DatesPill project={project} onSave={(patch) => void run(() => updateProjectAction({ id: project.id, ...patch }))} />
      <Picker
        width={280}
        trigger={
          <button type="button" className={pillClass}>
            {projectTeams.length === 1 ? (
              projectTeams[0]!.icon ? <Emoji value={projectTeams[0]!.icon} className="text-[12px] leading-none" /> : <span className="h-2.5 w-2.5 rounded-sm" style={{ background: projectTeams[0]!.color }} />
            ) : (
              <Users className="h-3.5 w-3.5 text-muted-foreground" />
            )}
            <span className={projectTeams.length ? "" : "text-muted-foreground"}>{projectTeams.length === 0 ? "Teams" : projectTeams.length === 1 ? projectTeams[0]!.name : `${projectTeams.length} teams`}</span>
          </button>
        }
        placeholder="Change teams..."
        shortcut="P then T"
        multi
        selected={project.teamIds}
        groups={[
          {
            options: teams.map((team) => ({
              id: team.id,
              label: team.name,
              icon: team.icon ? <Emoji value={team.icon} className="text-[12px] leading-none" /> : <span className="h-2.5 w-2.5 rounded-sm" style={{ background: team.color }} />,
              hint: `${team.issueCount} ${team.issueCount === 1 ? "issue" : "issues"}`,
              keywords: [team.key],
            })),
          },
        ]}
        onSelect={(id) => {
          const next = project.teamIds.includes(id) ? project.teamIds.filter((item) => item !== id) : [...project.teamIds, id];
          void run(() => setProjectTeamsAction(project.id, next));
        }}
      />
      {projectLabels.map((label) => (
        <span key={label.id} className={pillClass}>
          <span className="h-2 w-2 rounded-full" style={{ background: label.color }} />
          {label.name}
        </span>
      ))}
      <Picker
        trigger={
          <button type="button" aria-label="Add label" className={cn(pillClass, "w-7 justify-center px-0")}>
            <Plus className="h-3.5 w-3.5 text-muted-foreground" />
          </button>
        }
        placeholder="Add labels..."
        multi
        selected={project.labelIds}
        groups={[{ options: labels.map((label) => ({ id: label.id, label: label.name, icon: <span className="h-2 w-2 rounded-full" style={{ background: label.color }} /> })) }]}
        onSelect={(id) => {
          const next = project.labelIds.includes(id) ? project.labelIds.filter((item) => item !== id) : [...project.labelIds, id];
          void run(() => setProjectLabelsAction(project.id, next));
        }}
        footer={labels.length === 0 ? <p className="px-2 py-2 text-[12px] text-muted-foreground">No project labels. Create them in Settings › Labels.</p> : null}
      />
    </div>
  );
}

function DatesPill({ project, onSave }: { project: ProjectDetail; onSave: (patch: { startDate?: string | null; targetDate?: string | null }) => void }) {
  const start = project.startDate ? formatLinearDate(project.startDate) : null;
  const target = project.targetDate ? formatLinearDate(project.targetDate) : null;
  const label = start && target ? `${start} → ${target}` : start ? `${start} →` : target ? `→ ${target}` : "Dates";
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button type="button" className={pillClass}>
          <CalendarDays className="h-3.5 w-3.5 text-muted-foreground" />
          <span className={start || target ? "" : "text-muted-foreground"}>{label}</span>
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-64 p-3 text-[13px]">
        <label className="flex items-center justify-between gap-2">
          <span className="text-muted-foreground">Start date</span>
          <input type="date" defaultValue={project.startDate ?? ""} onChange={(event) => onSave({ startDate: event.target.value || null })} className="h-7 rounded-md border border-border bg-transparent px-2 text-[12px] [color-scheme:dark]" />
        </label>
        <label className="mt-2 flex items-center justify-between gap-2">
          <span className="text-muted-foreground">Target date</span>
          <input type="date" defaultValue={project.targetDate ?? ""} onChange={(event) => onSave({ targetDate: event.target.value || null })} className="h-7 rounded-md border border-border bg-transparent px-2 text-[12px] [color-scheme:dark]" />
        </label>
      </PopoverContent>
    </Popover>
  );
}

export function Collapsible({ title, children, className, right }: { title: string; children: ReactNode; className?: string; right?: ReactNode }) {
  const [open, setOpen] = useState(true);
  return (
    <div className={className}>
      <div className="group flex items-center gap-1">
        <button type="button" onClick={() => setOpen((value) => !value)} className="inline-flex items-center gap-1 rounded px-1 py-0.5 -ml-1 text-[13px] font-medium text-muted-foreground hover:text-foreground">
          {title}
          <ChevronDown className={cn("h-3 w-3 transition-transform", !open && "-rotate-90")} />
        </button>
        {right ? <div className="ml-auto">{right}</div> : null}
      </div>
      {open ? <div className="mt-2">{children}</div> : null}
    </div>
  );
}

function DetailsRail({ project, labels }: { project: ProjectDetail; labels: LabelRecord[] }) {
  const projectLabels = labels.filter((label) => project.labelIds.includes(label.id));
  return (
    <aside className="w-[300px] shrink-0 overflow-y-auto border-l border-border/70 px-5 py-5 text-[13px]">
      <p className="text-[12px] font-medium text-muted-foreground">Progress</p>
      <div className="mt-3 grid grid-cols-2 gap-3">
        <div>
          <p className="text-[12px] text-muted-foreground">Scope</p>
          <p className="mt-0.5 tabular-nums">{project.issueCount}</p>
        </div>
        <div>
          <p className="text-[12px] text-muted-foreground">Completed</p>
          <p className="mt-0.5 tabular-nums">
            {project.doneCount} <span className="text-muted-foreground">· {project.percentComplete}%</span>
          </p>
        </div>
      </div>
      <div className="mt-3">
        <MiniSparkline values={project.sparkline} width={256} height={40} />
      </div>
      {projectLabels.length > 0 ? (
        <>
          <p className="mt-6 flex items-center gap-1.5 text-[12px] font-medium text-muted-foreground">
            <Tag className="h-3 w-3" />
            Labels
          </p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {projectLabels.map((label) => (
              <span key={label.id} className="inline-flex h-6 items-center gap-1.5 rounded-full border border-border/80 px-2 text-[12px]">
                <span className="h-2 w-2 rounded-full" style={{ background: label.color }} />
                {label.name}
              </span>
            ))}
          </div>
        </>
      ) : null}
      {project.milestones.length > 0 ? (
        <>
          <p className="mt-6 text-[12px] font-medium text-muted-foreground">Milestones</p>
          <ul className="mt-2 flex flex-col gap-1.5">
            {project.milestones.map((milestone) => (
              <li key={milestone.id} className="flex items-center gap-2">
                <DiamondGlyph filled={Boolean(milestone.completedAt)} className={milestone.completedAt ? "text-[#5e6ad2]" : "text-muted-foreground"} />
                <span className="min-w-0 flex-1 truncate">{milestone.name}</span>
                <span className="text-[12px] text-muted-foreground">{milestone.completedAt ? "Done" : formatLinearDate(milestone.targetDate)}</span>
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </aside>
  );
}
