"use client";

import { createProjectUpdateAction } from "@/lib/actions";
import type { ProjectDetail, ProjectStatusRecord } from "@cline/db";
import { cn } from "@cline/ui";
import { CalendarDays, Pencil, Plus, Sparkles, Tag, UserRound, Users } from "lucide-react";
import { MentionText } from "@/components/mentions/mention-text";
import { useMentionInput } from "@/components/mentions/use-mention-input";
import { useMemo, useRef, useState, type ReactNode } from "react";
import { Initials, formatLinearDate, shortDate } from "@/components/linear/chrome";
import { DiamondGlyph, HEALTH_LABEL, HealthGlyph, PRIORITY_LABEL, PriorityGlyph, ProjectGlyph, StatusRing } from "@/components/linear/glyphs";
import { Picker } from "@/components/linear/picker";
import type { ProjectActivityEvent, ProjectMemberOption } from "./project-detail";
import { useProjectRunner } from "./use-project-runner";

const FIELD_LABEL: Record<string, string> = {
  name: "renamed the project",
  summary: "updated the summary",
  leadId: "changed the lead",
  priority: "changed priority",
  targetDate: "changed the target date",
  startDate: "changed the start date",
  publicOnRoadmap: "changed roadmap visibility",
  icon: "changed the icon",
  color: "changed the color",
  health: "changed health",
};

type FeedItem =
  | { kind: "event"; id: string; at: string; icon: ReactNode; actor: string; text: ReactNode }
  | { kind: "update"; id: string; at: string; update: ProjectDetail["updates"][number] };

export function ProjectActivity({
  project,
  statuses,
  members,
  activity,
  viewerId,
}: {
  project: ProjectDetail;
  statuses: ProjectStatusRecord[];
  members: ProjectMemberOption[];
  activity: ProjectActivityEvent[];
  viewerId: string;
}) {
  const nameById = useMemo(() => new Map(members.map((member) => [member.id, member.name || member.email])), [members]);
  const feed = useMemo(() => buildFeed(project, statuses, activity, nameById), [project, statuses, activity, nameById]);
  const groups = useMemo(() => {
    const out: { label: string; items: FeedItem[] }[] = [];
    for (const item of feed) {
      const date = new Date(item.at);
      const label = date.toLocaleString("en-US", { month: "long", ...(date.getFullYear() !== new Date().getFullYear() ? { year: "numeric" } : {}) });
      const last = out[out.length - 1];
      if (last && last.label === label) last.items.push(item);
      else out.push({ label, items: [item] });
    }
    return out;
  }, [feed]);

  return (
    <div className="mx-auto w-full max-w-[740px] px-6 pb-24 pt-10 text-[13px]">
      <Composer project={project} activity={activity} viewer={nameById.get(viewerId) ?? null} />
      {groups.length === 0 ? <p className="mt-10 text-muted-foreground">No activity yet</p> : null}
      {groups.map((group) => (
        <section key={group.label} className="mt-10">
          <h3 className="text-[13px] font-medium text-foreground">{group.label}</h3>
          <ul className="mt-3 flex flex-col">
            {group.items.map((item) =>
              item.kind === "update" ? (
                <li key={item.id} className="my-2 rounded-lg border border-border/70 bg-card/40 px-4 py-3">
                  <div className="flex items-center gap-2 text-[12px] text-muted-foreground">
                    <Initials name={item.update.authorName} size={18} />
                    <span className="font-medium text-foreground/90">{item.update.authorName || "Someone"}</span>
                    <span className="inline-flex h-5 items-center gap-1 rounded-full border border-border/80 px-1.5 text-foreground/90">
                      <HealthGlyph health={item.update.health} size={12} />
                      {HEALTH_LABEL[item.update.health] ?? item.update.health}
                    </span>
                    <span>·</span>
                    <span>{shortDate(item.at)}</span>
                  </div>
                  <p className="mt-2 whitespace-pre-wrap leading-relaxed text-foreground/90">
                    <MentionText text={item.update.bodyMd} />
                  </p>
                </li>
              ) : (
                <li key={item.id} className="flex min-h-8 items-center gap-2.5 py-1 text-muted-foreground">
                  <span className="flex w-4 justify-center">{item.icon}</span>
                  <span className="min-w-0 flex-1">
                    <span className="font-medium text-foreground/90">{item.actor}</span> {item.text}
                    <span className="ml-1.5">· {shortDate(item.at)}</span>
                  </span>
                </li>
              ),
            )}
          </ul>
        </section>
      ))}
    </div>
  );
}

function buildFeed(project: ProjectDetail, statuses: ProjectStatusRecord[], activity: ProjectActivityEvent[], names: Map<string, string>): FeedItem[] {
  const statusName = new Map(statuses.map((status) => [status.id, status]));
  const milestoneName = new Map(project.milestones.map((milestone) => [milestone.id, milestone.name]));
  const items: FeedItem[] = [];
  let previousStatus: string | null = null;
  const muted = "text-foreground/90";
  for (const event of activity) {
    const actor = (event.actorId && names.get(event.actorId)) || "Someone";
    const base = { kind: "event" as const, id: event.id, at: event.createdAt, actor };
    if (event.action === "project.created") {
      items.push({ ...base, icon: <ProjectGlyph icon={project.icon} color={project.color} size={13} />, text: "created the project" });
    } else if (event.action === "project.status_changed") {
      const next = statusName.get(String(event.metadata.statusId ?? ""));
      const before = previousStatus ? statusName.get(previousStatus) : undefined;
      previousStatus = String(event.metadata.statusId ?? "");
      items.push({
        ...base,
        icon: <StatusRing category={next?.category ?? "planned"} percent={next?.category === "started" ? 50 : 0} size={13} />,
        text: before ? (
          <>
            changed status from <span className={muted}>{before.name}</span> to <span className={muted}>{next?.name ?? "a new status"}</span>
          </>
        ) : (
          <>
            changed status to <span className={muted}>{next?.name ?? "a new status"}</span>
          </>
        ),
      });
    } else if (event.action === "project.updated") {
      const fields = (Array.isArray(event.metadata.fields) ? (event.metadata.fields as string[]) : []).filter((field) => field !== "id" && FIELD_LABEL[field]);
      if (fields.length === 0) continue;
      const icon = fields.includes("priority") ? <PriorityGlyph priority={project.priority} size={13} /> : fields.some((field) => field.endsWith("Date")) ? <CalendarDays className="h-3.5 w-3.5" /> : fields.includes("leadId") ? <UserRound className="h-3.5 w-3.5" /> : <Pencil className="h-3.5 w-3.5" />;
      items.push({ ...base, icon, text: fields.length > 3 ? "updated the project" : fields.map((field) => FIELD_LABEL[field]).join(", ") });
    } else if (event.action === "project.teams_set") {
      items.push({ ...base, icon: <Users className="h-3.5 w-3.5" />, text: "changed teams" });
    } else if (event.action === "project.labels_set") {
      items.push({ ...base, icon: <Tag className="h-3.5 w-3.5" />, text: "changed labels" });
    } else if (event.action === "project.milestone_created" || event.action === "project.milestone_updated") {
      const name = milestoneName.get(event.entityId ?? "");
      items.push({
        ...base,
        icon: event.action === "project.milestone_created" ? <Plus className="h-3.5 w-3.5" /> : <DiamondGlyph />,
        text: (
          <>
            {event.action === "project.milestone_created" ? "added milestone" : "updated milestone"} {name ? <span className={muted}>{name}</span> : null}
          </>
        ),
      });
    }
  }
  for (const update of project.updates) items.push({ kind: "update", id: update.id, at: update.createdAt, update });
  return items.sort((a, b) => (a.at < b.at ? 1 : -1));
}

function Composer({ project, activity, viewer }: { project: ProjectDetail; activity: ProjectActivityEvent[]; viewer: string | null }) {
  const { run, pending } = useProjectRunner();
  const [focused, setFocused] = useState(false);
  const [body, setBody] = useState("");
  const areaRef = useRef<HTMLTextAreaElement>(null);
  const mention = useMentionInput({ areaRef, value: body, setValue: setBody });
  const [health, setHealth] = useState(project.health === "none" ? "on_track" : project.health);
  const since = project.updates[0]?.createdAt ?? null;
  const changed = useMemo(() => {
    const fields = new Set<string>();
    for (const event of activity) {
      if (since && event.createdAt <= since) continue;
      if (event.action === "project.updated" && Array.isArray(event.metadata.fields)) for (const field of event.metadata.fields as string[]) fields.add(field);
    }
    return fields;
  }, [activity, since]);
  const completedMilestones = project.milestones.filter((milestone) => milestone.completedAt && (!since || milestone.completedAt > since));
  const rows: { label: string; value: ReactNode }[] = [];
  if (changed.has("priority"))
    rows.push({
      label: "Priority",
      value: (
        <>
          <span className="text-muted-foreground">→</span>
          <PriorityGlyph priority={project.priority} size={13} />
          {PRIORITY_LABEL[project.priority]}
        </>
      ),
    });
  if (changed.has("targetDate"))
    rows.push({
      label: "Target date",
      value: (
        <>
          <span className="text-muted-foreground">→</span>
          {project.targetDate ? formatLinearDate(project.targetDate) : "No target date"}
        </>
      ),
    });
  if (changed.has("startDate"))
    rows.push({
      label: "Start date",
      value: (
        <>
          <span className="text-muted-foreground">→</span>
          {project.startDate ? formatLinearDate(project.startDate) : "No start date"}
        </>
      ),
    });

  function draft(): string {
    const lines = rows.map((row) => `- ${row.label} changed`);
    lines.push(`- Progress: ${project.percentComplete}% (${project.doneCount}/${project.issueCount} issues done)`);
    for (const milestone of completedMilestones) lines.push(`- Completed milestone ${milestone.name}`);
    return lines.join("\n");
  }

  return (
    <div className={cn("rounded-xl border bg-card/40 transition-colors", focused ? "border-[#5e6ad2]/70" : "border-border/80")} onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}>
      <div className="flex items-center gap-2 px-4 pt-3">
        <div className="inline-flex h-7 items-center rounded-full border border-border/80 p-0.5 text-[12px]">
          <button type="button" disabled title="Project comments are not available yet" className="h-6 rounded-full px-2.5 text-muted-foreground disabled:cursor-not-allowed">
            Comment
          </button>
          <button type="button" className="h-6 rounded-full bg-accent px-2.5 font-medium text-foreground">
            Update
          </button>
        </div>
        <Picker
          trigger={
            <button type="button" className="inline-flex h-7 items-center gap-1.5 rounded-full border border-border/80 px-2.5 text-[12px] hover:bg-accent">
              <HealthGlyph health={health} size={13} />
              {HEALTH_LABEL[health]}
            </button>
          }
          placeholder="Set project health..."
          selected={[health]}
          groups={[{ options: ["on_track", "at_risk", "off_track"].map((item) => ({ id: item, label: HEALTH_LABEL[item] ?? item, icon: <HealthGlyph health={item} size={13} /> })) }]}
          onSelect={setHealth}
        />
      </div>
      <div className="relative">
        {mention.picker}
        <textarea
          ref={areaRef}
          {...mention.handlers}
          value={body}
          onChange={(event) => setBody(event.target.value)}
          onKeyDown={(event) => void mention.onKeyDown(event)}
          placeholder="Write a project update..."
          rows={3}
          className="mt-2 block w-full resize-none bg-transparent px-4 text-[14px] leading-relaxed outline-none [field-sizing:content] placeholder:text-muted-foreground/60"
        />
      </div>
      <div className="mx-4 mt-2 rounded-lg border border-border/60 px-3 py-2.5 text-[12px]">
        {rows.map((row) => (
          <div key={row.label} className="flex h-6 items-center gap-2">
            <span className="w-24 text-muted-foreground">{row.label}</span>
            <span className="flex items-center gap-1.5 text-foreground/90">{row.value}</span>
          </div>
        ))}
        <div className="flex min-h-6 items-start gap-2 pt-0.5">
          <span className="w-24 shrink-0 text-muted-foreground">{since ? `Progress since ${shortDate(since)}` : "Progress"}</span>
          <span className="flex flex-col gap-1 text-foreground/90">
            <span className="flex items-center gap-1.5">
              <StatusRing category={project.status} percent={project.percentComplete} size={13} />
              {project.percentComplete}% · {project.doneCount} of {project.issueCount} issues done
            </span>
            {completedMilestones.map((milestone) => (
              <span key={milestone.id} className="flex items-center gap-1.5">
                <DiamondGlyph filled className="text-[#5e6ad2]" />
                {milestone.name}
                <span className="text-muted-foreground">completed</span>
              </span>
            ))}
          </span>
        </div>
      </div>
      <div className="flex items-center justify-between px-3 py-2.5">
        <button
          type="button"
          onClick={() => setBody((current) => (current.trim() ? `${current}\n\n${draft()}` : draft()))}
          className="inline-flex h-7 items-center gap-1.5 rounded-md px-2 text-[12px] text-muted-foreground hover:bg-accent hover:text-foreground"
          title="Draft the update from the changes above"
        >
          <Sparkles className="h-3.5 w-3.5" />
          Write with Agent
        </button>
        <button
          type="button"
          disabled={pending || !body.trim()}
          onClick={() =>
            void run(async () => {
              await createProjectUpdateAction({ projectId: project.id, health, bodyMd: body });
              setBody("");
            })
          }
          className="inline-flex h-7 items-center rounded-md bg-foreground/90 px-3 text-[12px] font-medium text-background hover:bg-foreground disabled:opacity-40"
        >
          Post update
        </button>
      </div>
      <span className="sr-only">{viewer}</span>
    </div>
  );
}
