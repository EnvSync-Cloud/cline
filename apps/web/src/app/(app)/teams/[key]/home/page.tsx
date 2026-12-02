import { Crumb, CrumbSep, Initials, TopBar } from "@/components/linear/chrome";
import { summarizeCycles } from "@/components/cycles/cycle-data";
import { dateRange, dayNumber, dayOf, pct, shortDay } from "@/components/cycles/cycle-utils";
import { PersonDot, TeamSquare } from "@/components/cycles/cycle-ui";
import { relativeTime } from "@/components/docs/doc-comment-threads";
import { StatusIcon, statusKind } from "@/components/issues/status-icon";
import { DiamondGlyph, HEALTH_LABEL, HealthGlyph, ProjectGlyph } from "@/components/linear/glyphs";
import { getSession } from "@/lib/auth";
import { loadVisibleTeam } from "@/lib/team-page";
import { displayIssueKey } from "@cline/config/constants";
import { getBoardData, listAnnouncements, listMilestonesForProjects, listProjects, listSprints, listTeamCycles, listTeamMembers } from "@cline/db";
import type { BoardIssue } from "@cline/db";
import { EmptyState } from "@cline/ui";
import { ArrowUpRight, Bell, Box, FileText, ListChecks, Pin, Plus, Repeat, Settings, Timer, Users } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

export const dynamic = "force-dynamic";

const DAY = 86_400_000;
const HEALTH_BADGE: Record<string, string> = {
  on_track: "text-emerald-400",
  at_risk: "text-amber-400",
  off_track: "text-red-400",
};

function isCanceled(issue: BoardIssue): boolean {
  return Boolean(issue.canceledAt) || statusKind(issue.workflowStateName ?? issue.state) === "canceled";
}

function isDone(issue: BoardIssue): boolean {
  return issue.state === "Done" || statusKind(issue.workflowStateName ?? issue.state) === "done";
}

function Card({ title, href, linkLabel = "View all", children, className }: { title: string; href?: string; linkLabel?: string; children: ReactNode; className?: string }) {
  return (
    <section className={`overflow-hidden rounded-lg border border-white/[0.06] bg-[#141517] ${className ?? ""}`}>
      <header className="flex h-9 items-center justify-between border-b border-white/[0.06] px-3">
        <h2 className="text-[12px] font-medium text-foreground/90">{title}</h2>
        {href ? (
          <Link href={href} className="inline-flex items-center gap-0.5 text-[12px] text-muted-foreground transition-colors hover:text-foreground">
            {linkLabel}
            <ArrowUpRight className="h-3 w-3" />
          </Link>
        ) : null}
      </header>
      {children}
    </section>
  );
}

function Empty({ children }: { children: ReactNode }) {
  return <p className="px-3 py-5 text-center text-[12px] text-muted-foreground">{children}</p>;
}

function Bar({ value, tone = "#5e6ad2", className }: { value: number; tone?: string; className?: string }) {
  return (
    <span className={`block h-1 overflow-hidden rounded-full bg-white/[0.07] ${className ?? ""}`}>
      <span className="block h-full rounded-full" style={{ width: `${Math.min(100, Math.max(0, value))}%`, background: tone }} />
    </span>
  );
}

function Stat({ label, value, sub, children, href }: { label: string; value: ReactNode; sub?: ReactNode; children?: ReactNode; href: string }) {
  return (
    <Link href={href} className="group block rounded-lg border border-white/[0.06] bg-[#141517] px-3 py-2.5 transition-colors hover:border-white/[0.12] hover:bg-[#17181b]">
      <span className="text-[12px] text-muted-foreground">{label}</span>
      <span className="mt-1 block truncate text-[20px] font-medium leading-6 tabular-nums text-foreground">{value}</span>
      {children}
      {sub ? <span className="mt-1.5 block truncate text-[12px] text-muted-foreground">{sub}</span> : null}
    </Link>
  );
}

export default async function TeamHomePage({ params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;
  const { team, allowed } = await loadVisibleTeam(key);
  if (!team) return <EmptyState title="Team not found" description="This shortcode is not an active team." />;
  if (!allowed) return <EmptyState title="Private team" description="You do not have access to this team." />;
  const session = await getSession();
  const [projects, sprints, cycles, board, members, announcements] = await Promise.all([
    listProjects(team.id),
    listSprints({ teamId: team.id }),
    listTeamCycles(team.id),
    getBoardData({ teamId: team.id, actorId: session?.user.id }),
    listTeamMembers(team.id),
    session ? listAnnouncements({ userId: session.user.id, scope: "team", teamId: team.id }) : Promise.resolve([]),
  ]);

  const now = Date.now();
  const today = new Date(now).toISOString().slice(0, 10);
  const base = `/teams/${team.key}`;

  // Issues
  const issues = board.issues;
  const open = issues.filter((issue) => !isDone(issue) && !isCanceled(issue));
  const counts = { progress: 0, todo: 0, backlog: 0 };
  for (const issue of open) {
    const kind = statusKind(issue.workflowStateName ?? issue.state);
    if (kind === "progress") counts.progress++;
    else if (kind === "backlog") counts.backlog++;
    else counts.todo++;
  }
  const completed = issues.filter((issue) => isDone(issue) && !isCanceled(issue));
  const stamp = (issue: BoardIssue) => new Date(issue.completedAt ?? issue.updatedAt).getTime();
  const done7 = completed.filter((issue) => now - stamp(issue) <= 7 * DAY).length;
  const done14 = completed.filter((issue) => now - stamp(issue) <= 14 * DAY).length;
  const scoped = issues.filter((issue) => !isCanceled(issue)).length;
  const recent = [...issues].sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()).slice(0, 8);

  // Projects & milestones
  const activeProjects = projects.filter((project) => project.status !== "completed" && project.status !== "canceled");
  const healthCount = { on_track: 0, at_risk: 0, off_track: 0 };
  for (const project of activeProjects) if (project.health in healthCount) healthCount[project.health as keyof typeof healthCount]++;
  const healthSummary = [healthCount.on_track && `${healthCount.on_track} on track`, healthCount.at_risk && `${healthCount.at_risk} at risk`, healthCount.off_track && `${healthCount.off_track} off track`].filter(Boolean).join(" · ");
  const projectById = new Map(projects.map((project) => [project.id, project]));
  const milestones = (await listMilestonesForProjects(activeProjects.map((project) => project.id)))
    .filter((milestone) => !milestone.completedAt)
    .sort((a, b) => (a.targetDate ?? "9999").localeCompare(b.targetDate ?? "9999"))
    .slice(0, 4);

  // Cycle / sprint
  const summaries = summarizeCycles(cycles, issues, [{ id: team.id, name: team.name, color: team.color }], today);
  const activeCycle = summaries.find((item) => item.status === "active") ?? null;
  const activeSprint = sprints.find((item) => item.status === "active") ?? null;
  const sprintDone = activeSprint ? activeSprint.issueCount - activeSprint.openCount : 0;
  const sprintPct = activeSprint ? pct(sprintDone, activeSprint.issueCount) : 0;
  const daysLeft = (end: string | null) => {
    const day = dayOf(end);
    return day ? Math.max(0, dayNumber(day) - dayNumber(today)) : null;
  };

  // Workload
  const load = new Map<string, { name: string; open: number; progress: number }>();
  let unassigned = 0;
  for (const issue of open) {
    if (!issue.assigneeId) {
      unassigned++;
      continue;
    }
    const row = load.get(issue.assigneeId) ?? { name: issue.assigneeName || issue.assigneeEmail || "Member", open: 0, progress: 0 };
    row.open++;
    if (statusKind(issue.workflowStateName ?? issue.state) === "progress") row.progress++;
    load.set(issue.assigneeId, row);
  }
  const workload = [...load.values()].sort((a, b) => b.open - a.open).slice(0, 6);
  const maxLoad = Math.max(unassigned, ...workload.map((row) => row.open), 1);

  const quick = [
    { href: `${base}/issues`, label: "Issues", icon: ListChecks },
    { href: `${base}/views`, label: "Views", icon: Box },
    { href: `${base}/docs`, label: "Documents", icon: FileText },
    { href: `${base}/sprints`, label: "Sprints", icon: Timer, count: sprints.length },
    { href: `${base}/cycles`, label: "Cycles", icon: Repeat, count: cycles.length },
    { href: `/announcements?scope=team&team=${team.id}`, label: "Announcements", icon: Bell, count: announcements.length },
  ];
  const actionClass =
    "inline-flex h-7 items-center gap-1.5 rounded-md border border-white/[0.08] px-2.5 text-[12px] text-foreground/90 transition-colors hover:bg-white/[0.05] [&_svg]:h-3.5 [&_svg]:w-3.5";

  return (
    <section className="flex min-h-full flex-col bg-[#0f1012]">
      <TopBar>
        <Crumb href={`${base}/issues`}>
          <TeamSquare name={team.name} color={team.color} />
          {team.name}
        </Crumb>
        <CrumbSep />
        <Crumb current>Home</Crumb>
      </TopBar>
      <div className="mx-auto w-full max-w-[1120px] space-y-4 px-6 py-5 text-[13px]">
        {/* Header + quick actions */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[14px] font-semibold text-white" style={{ background: team.color }}>
              {team.name.slice(0, 1).toUpperCase()}
            </span>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="truncate text-[15px] font-medium text-foreground">{team.name}</h1>
                <span className="rounded border border-white/[0.08] bg-white/[0.03] px-1.5 text-[11px] font-medium leading-[18px] tracking-wide text-muted-foreground">{team.key}</span>
              </div>
              <div className="mt-0.5 flex items-center gap-2 text-[12px] text-muted-foreground">
                <span className="flex -space-x-1">
                  {members.slice(0, 4).map((member) => (
                    <span key={member.userId} className="rounded-full ring-2 ring-[#0f1012]">
                      <Initials name={member.name || member.email} size={16} />
                    </span>
                  ))}
                </span>
                <span className="inline-flex items-center gap-1">
                  <Users className="h-3 w-3" />
                  {team.memberCount} {team.memberCount === 1 ? "member" : "members"}
                </span>
                {team.description ? <span className="hidden max-w-[360px] truncate md:inline">· {team.description}</span> : null}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <Link href={`${base}/issues?compose=1`} className="inline-flex h-7 items-center gap-1.5 rounded-md bg-[#5e6ad2] px-2.5 text-[12px] font-medium text-white transition-colors hover:bg-[#6c78e0] [&_svg]:h-3.5 [&_svg]:w-3.5">
              <Plus />
              New issue
            </Link>
            <Link href={`${base}/projects`} className={actionClass}>
              <Box />
              Projects
            </Link>
            {session?.user.role === "admin" ? (
              <Link href={`/settings/administration/teams/${team.key}/general`} className={actionClass}>
                <Settings />
                Team settings
              </Link>
            ) : null}
          </div>
        </div>

        {/* Stats strip */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <Stat
            label="Open issues"
            value={open.length}
            href={`${base}/issues`}
            sub={
              <span className="inline-flex items-center gap-2.5">
                <span>{counts.progress} in progress</span>
                <span>{counts.todo} todo</span>
                <span>{counts.backlog} backlog</span>
              </span>
            }
          />
          {activeCycle ? (
            <Stat
              label={`Active cycle · ${activeCycle.cycle.name?.trim() || `Cycle ${activeCycle.cycle.number ?? ""}`}`}
              value={`${activeCycle.percent}%`}
              href={`${base}/cycles`}
              sub={`${dateRange(activeCycle.cycle.startsAt, activeCycle.cycle.endsAt)}${daysLeft(activeCycle.cycle.endsAt) != null ? ` · ${daysLeft(activeCycle.cycle.endsAt)}d left` : ""}`}
            >
              <Bar value={activeCycle.percent} className="mt-1.5" />
            </Stat>
          ) : activeSprint ? (
            <Stat label={`Active sprint · ${activeSprint.name}`} value={`${sprintPct}%`} href={`${base}/sprints?sprint=${activeSprint.id}`} sub={dateRange(activeSprint.startsAt, activeSprint.endsAt)}>
              <Bar value={sprintPct} className="mt-1.5" />
            </Stat>
          ) : (
            <Stat label="Active cycle / sprint" value={<span className="text-[14px] font-normal text-muted-foreground">None active</span>} href={`${base}/cycles`} sub="Plan a cycle or start a sprint →" />
          )}
          <Stat
            label="Active projects"
            value={activeProjects.length}
            href={`${base}/projects`}
            sub={healthSummary || (activeProjects.length ? "No health updates yet" : "No active projects")}
          />
          <Stat label="Completed recently" value={done7} href={`${base}/issues`} sub={`last 7 days · ${done14} in 14 days · ${pct(completed.length, scoped)}% done overall`} />
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
          {/* Primary column */}
          <div className="min-w-0 space-y-4">
            <Card title="Active projects" href={`${base}/projects`}>
              {activeProjects.length === 0 ? (
                <Empty>No active projects. Projects you create for {team.name} appear here.</Empty>
              ) : (
                <ul>
                  {activeProjects.slice(0, 6).map((project) => (
                    <li key={project.id} className="border-b border-white/[0.04] last:border-0">
                      <Link href={`/projects/${project.id}`} className="flex h-10 items-center gap-2.5 px-3 transition-colors hover:bg-white/[0.03]">
                        <ProjectGlyph icon={project.icon} color={project.color} size={14} />
                        <span className="min-w-0 flex-1 truncate text-foreground">{project.name}</span>
                        <span className={`hidden shrink-0 items-center gap-1 text-[12px] sm:inline-flex ${HEALTH_BADGE[project.health] ?? "text-muted-foreground"}`}>
                          <HealthGlyph health={project.health} size={12} />
                          {HEALTH_LABEL[project.health] ?? HEALTH_LABEL.none}
                        </span>
                        <span className="flex w-[104px] shrink-0 items-center gap-2">
                          <Bar value={project.percentComplete} tone={project.color || "#5e6ad2"} className="flex-1" />
                          <span className="w-8 text-right text-[12px] tabular-nums text-muted-foreground">{project.percentComplete}%</span>
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
              <div className="border-t border-white/[0.06] bg-white/[0.015]">
                <div className="px-3 pb-1 pt-2 text-[12px] font-medium text-muted-foreground">Upcoming milestones</div>
                {milestones.length === 0 ? (
                  <p className="px-3 pb-3 text-[12px] text-muted-foreground/80">No upcoming milestones.</p>
                ) : (
                  <ul className="pb-1">
                    {milestones.map((milestone) => {
                      const project = projectById.get(milestone.projectId);
                      const overdue = Boolean(milestone.targetDate && milestone.targetDate.slice(0, 10) < today);
                      return (
                        <li key={milestone.id}>
                          <Link href={`/projects/${milestone.projectId}`} className="flex h-8 items-center gap-2.5 px-3 transition-colors hover:bg-white/[0.03]">
                            <DiamondGlyph className="h-3 w-3 text-muted-foreground" />
                            <span className="min-w-0 flex-1 truncate text-foreground/90">{milestone.name}</span>
                            {project ? <span className="hidden max-w-[160px] truncate text-[12px] text-muted-foreground sm:block">{project.name}</span> : null}
                            <span className={`w-14 shrink-0 text-right text-[12px] tabular-nums ${overdue ? "text-red-400" : "text-muted-foreground"}`}>{milestone.targetDate ? shortDay(dayOf(milestone.targetDate)) : "No date"}</span>
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            </Card>

            <Card title="Recent activity" href={`${base}/issues`}>
              {recent.length === 0 ? (
                <Empty>No issues yet. Create the first one to start the feed.</Empty>
              ) : (
                <ul>
                  {recent.map((issue) => {
                    const issueKey = displayIssueKey(issue);
                    const person = issue.assigneeName || issue.assigneeEmail;
                    return (
                      <li key={issue.id} className="border-b border-white/[0.04] last:border-0">
                        <Link href={`/issues/${issueKey}`} className="flex h-9 items-center gap-2.5 px-3 transition-colors hover:bg-white/[0.03]">
                          <span className="w-[56px] shrink-0 truncate text-[12px] tabular-nums text-muted-foreground">{issueKey}</span>
                          <StatusIcon name={issue.workflowStateName ?? issue.state} />
                          <span className="min-w-0 flex-1 truncate text-foreground">{issue.title}</span>
                          {person ? <PersonDot name={person} size={18} /> : <span className="h-[18px] w-[18px] rounded-full border border-dashed border-white/20" />}
                          <span className="w-[72px] shrink-0 text-right text-[12px] text-muted-foreground">{relativeTime(issue.updatedAt, now)}</span>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              )}
            </Card>
          </div>

          {/* Secondary column */}
          <div className="min-w-0 space-y-4">
            <Card title="Team workload" href={`${base}/issues`} linkLabel="Issues">
              {workload.length === 0 && unassigned === 0 ? (
                <Empty>No open issues to distribute.</Empty>
              ) : (
                <ul className="space-y-2.5 px-3 py-3">
                  {workload.map((row) => (
                    <li key={row.name} className="flex items-center gap-2.5">
                      <PersonDot name={row.name} size={18} />
                      <span className="w-[92px] shrink-0 truncate">{row.name}</span>
                      <Bar value={(row.open / maxLoad) * 100} className="flex-1" />
                      <span className="w-[52px] shrink-0 text-right text-[12px] tabular-nums text-muted-foreground">
                        {row.open}
                        {row.progress ? <span className="text-[#f2c94c]"> · {row.progress}</span> : null}
                      </span>
                    </li>
                  ))}
                  {unassigned > 0 ? (
                    <li className="flex items-center gap-2.5">
                      <span className="h-[18px] w-[18px] shrink-0 rounded-full border border-dashed border-white/25" />
                      <span className="w-[92px] shrink-0 truncate text-muted-foreground">Unassigned</span>
                      <Bar value={(unassigned / maxLoad) * 100} tone="#6b6f76" className="flex-1" />
                      <span className="w-[52px] shrink-0 text-right text-[12px] tabular-nums text-muted-foreground">{unassigned}</span>
                    </li>
                  ) : null}
                </ul>
              )}
            </Card>

            <Card title={activeCycle || !activeSprint ? "Cycle" : "Sprint"} href={activeCycle || !activeSprint ? `${base}/cycles` : `${base}/sprints`}>
              {activeCycle ? (
                <div className="space-y-2 px-3 py-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-foreground">{activeCycle.cycle.name?.trim() || `Cycle ${activeCycle.cycle.number ?? ""}`}</span>
                    <span className="text-[12px] tabular-nums text-muted-foreground">{activeCycle.percent}%</span>
                  </div>
                  <Bar value={activeCycle.percent} />
                  <div className="flex items-center justify-between text-[12px] text-muted-foreground">
                    <span>{dateRange(activeCycle.cycle.startsAt, activeCycle.cycle.endsAt)}</span>
                    <span>
                      {activeCycle.done}/{activeCycle.total} done · {activeCycle.started} started
                    </span>
                  </div>
                </div>
              ) : activeSprint ? (
                <div className="space-y-2 px-3 py-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-foreground">{activeSprint.name}</span>
                    <span className="text-[12px] tabular-nums text-muted-foreground">{sprintPct}%</span>
                  </div>
                  <Bar value={sprintPct} />
                  <div className="flex items-center justify-between text-[12px] text-muted-foreground">
                    <span>{dateRange(activeSprint.startsAt, activeSprint.endsAt)}</span>
                    <span>
                      {sprintDone}/{activeSprint.issueCount} done
                    </span>
                  </div>
                </div>
              ) : (
                <Empty>
                  No active cycle or sprint.{" "}
                  <Link href={`${base}/cycles`} className="text-[#8b94ee] hover:underline">
                    Set up cycles
                  </Link>
                </Empty>
              )}
            </Card>

            {announcements.length > 0 ? (
              <Card title="Announcements" href={`/announcements?scope=team&team=${team.id}`}>
                <ul>
                  {announcements.slice(0, 3).map((item) => (
                    <li key={item.id} className="border-b border-white/[0.04] last:border-0">
                      <Link href={`/announcements?scope=team&team=${team.id}`} className="block px-3 py-2 transition-colors hover:bg-white/[0.03]">
                        <span className="flex items-center gap-1.5">
                          {item.pinned ? <Pin className="h-3 w-3 shrink-0 text-[#8b94ee]" /> : null}
                          <span className="truncate text-foreground">{item.title}</span>
                        </span>
                        <span className="mt-0.5 block text-[12px] text-muted-foreground">
                          {item.authorName ? `${item.authorName} · ` : ""}
                          {relativeTime(item.createdAt, now)}
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </Card>
            ) : null}

            <Card title="Quick navigation">
              <ul className="grid grid-cols-2 gap-px bg-white/[0.04] p-0">
                {quick.map(({ href, label, icon: Icon, count }) => (
                  <li key={label} className="bg-[#141517]">
                    <Link href={href} className="flex h-8 items-center gap-2 px-3 text-muted-foreground transition-colors hover:bg-white/[0.04] hover:text-foreground [&_svg]:h-3.5 [&_svg]:w-3.5">
                      <Icon />
                      <span className="flex-1 truncate text-[13px]">{label}</span>
                      {count ? <span className="text-[12px] tabular-nums text-muted-foreground/70">{count}</span> : null}
                    </Link>
                  </li>
                ))}
              </ul>
            </Card>
          </div>
        </div>
      </div>
    </section>
  );
}
