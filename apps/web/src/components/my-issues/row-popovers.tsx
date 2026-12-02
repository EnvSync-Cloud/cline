"use client";

import { StatusIcon } from "@/components/issues/status-icon";
import { PRIORITY_LABEL, PriorityGlyph, ProjectGlyph } from "@/components/linear/glyphs";
import { ESTIMATE_CHOICES, type EstimateScale } from "@cline/config/constants";
import { cn, Popover, PopoverAnchor, PopoverContent } from "@cline/ui";
import { CalendarDays, CalendarPlus, CalendarX2, Layers, PencilLine, Tag, Triangle, UserMinus } from "lucide-react";
import Link from "next/link";
import { useRef, useState, type ReactNode } from "react";
import type { BulkOp } from "./bulk";
import { formatDue, fromIsoDate, parseDueInput, quickDates, toIsoDate } from "./due-date";
import { InlinePopover, stopRow, type ShellItem } from "./inline-popover";
import { Avatar, isOverdue, ProgressPie, shortDate } from "./parts";
import type { IssueRow, MyIssuesData, SubIssue } from "./types";

type Board = MyIssuesData["board"];
type OnOp = (op: BulkOp) => void;

const PRIORITIES = ["none", "urgent", "high", "medium", "low"] as const;
const pill = "inline-flex h-5 items-center gap-1.5 rounded-full border border-white/[0.08] px-2 text-[11.5px] text-muted-foreground hover:border-white/[0.16] hover:text-foreground";
const ghost = "h-5 w-5 justify-center text-muted-foreground/70 opacity-0 hover:bg-white/[0.06] hover:text-foreground group-hover:opacity-100 data-[state=open]:opacity-100 aria-expanded:opacity-100";

export function PriorityPopover({ row, onOp }: { row: IssueRow; onOp: OnOp }) {
  const items: ShellItem[] = PRIORITIES.map((priority, index) => ({
    id: priority,
    label: PRIORITY_LABEL[priority] ?? priority,
    icon: <PriorityGlyph priority={priority} size={14} />,
    shortcut: String(index),
    checked: (row.priority || "none") === priority,
    onSelect: () => priority !== row.priority && onOp({ type: "priority", priority }),
  }));
  return (
    <InlinePopover
      label={`Change priority: ${PRIORITY_LABEL[row.priority] ?? "No priority"}`}
      trigger={<PriorityGlyph priority={row.priority} size={14} />}
      triggerClassName="h-5 w-5 justify-center hover:bg-white/[0.06]"
      placeholder="Change priority to..."
      hint="P"
      items={items}
      numberShortcuts
      width={240}
    />
  );
}

export function StatusPopover({ row, board, onOp }: { row: IssueRow; board: Board; onOp: OnOp }) {
  const states = board.workflow?.states ?? [];
  const items: ShellItem[] = states.map((state, index) => ({
    id: state.id,
    label: state.name,
    icon: <StatusIcon name={state.name} />,
    shortcut: index < 9 ? String(index + 1) : undefined,
    checked: state.id === row.workflowStateId || (!row.workflowStateId && state.name === row.statusName),
    onSelect: () => state.id !== row.workflowStateId && onOp({ type: "status", stateId: state.id, name: state.name }),
  }));
  return (
    <InlinePopover
      label={`Change status: ${row.statusName}`}
      trigger={<StatusIcon name={row.statusName} className="h-[14px] w-[14px]" />}
      triggerClassName="h-5 w-5 justify-center hover:bg-white/[0.06]"
      placeholder="Change status..."
      hint="S"
      items={items}
      numberShortcuts
      emptyText="No workflow statuses for this team"
      width={240}
    />
  );
}

export function LabelsPopover({ row, board, onOp }: { row: IssueRow; board: Board; onOp: OnOp }) {
  // Freeze the "selected first" ordering while the popover is open so rows don't jump as you toggle.
  const [pinned, setPinned] = useState<Set<string>>(new Set());
  const has = new Set(row.labels.map((label) => label.id));
  const available = board.labels.filter((label) => !label.teamId || label.teamId === row.teamId || has.has(label.id));
  const option = (label: (typeof available)[number], section?: string): ShellItem => ({
    id: label.id,
    label: label.name,
    section,
    checkbox: true,
    checked: has.has(label.id),
    keepOpen: true,
    icon: <span className="h-2 w-2 rounded-full" style={{ background: label.color }} />,
    onSelect: () => onOp({ type: "label", labelId: label.id, add: !has.has(label.id) }),
  });
  const items: ShellItem[] = [
    ...available.filter((label) => pinned.has(label.id)).map((label) => option(label)),
    ...available.filter((label) => !pinned.has(label.id) && !label.teamId).map((label) => option(label, "Workspace labels")),
    ...available.filter((label) => !pinned.has(label.id) && label.teamId).map((label) => option(label, "Team labels")),
  ];
  const first = row.labels[0];
  return (
    <InlinePopover
      label="Change labels"
      onOpenChange={(open) => open && setPinned(new Set(row.labels.map((label) => label.id)))}
      trigger={
        first ? (
          <span className={pill} title={row.labels.map((item) => item.name).join(", ")}>
            <span className="h-2 w-2 rounded-full" style={{ background: first.color }} />
            <span className="max-w-[120px] truncate">{first.name}</span>
            {row.labels.length > 1 ? <span className="text-muted-foreground/70">+{row.labels.length - 1}</span> : null}
          </span>
        ) : (
          <Tag className="h-3.5 w-3.5" />
        )
      }
      triggerClassName={first ? "rounded-full" : ghost}
      placeholder="Change or add labels..."
      hint="L"
      items={items}
      emptyText="No labels"
      width={260}
    />
  );
}

export function DueDatePopover({ row, finished, onOp }: { row: IssueRow; finished: boolean; onOp: OnOp }) {
  const [custom, setCustom] = useState(false);
  const overdue = isOverdue(row.dueDate, finished);
  const set = (date: Date | null) => onOp({ type: "due", date: date ? toIsoDate(date) : null });
  const build = (query: string): ShellItem[] => {
    const parsed = query.trim() ? parseDueInput(query) : null;
    if (query.trim()) {
      return parsed
        ? [{ id: "parsed", label: formatDue(parsed), icon: <CalendarDays className="h-3.5 w-3.5" />, meta: "Set due date", onSelect: () => set(parsed) }]
        : [];
    }
    const quick = quickDates();
    const list: ShellItem[] = [];
    if (row.dueDate) list.push({ id: "remove", label: "Remove due date", icon: <CalendarX2 className="h-3.5 w-3.5" />, meta: formatDue(row.dueDate), onSelect: () => set(null) });
    list.push({ id: "custom", label: "Custom...", icon: <PencilLine className="h-3.5 w-3.5" />, keepOpen: true, onSelect: () => setCustom(true) });
    list.push({ id: "tomorrow", label: "Tomorrow", icon: <CalendarPlus className="h-3.5 w-3.5" />, meta: formatDue(quick.tomorrow), onSelect: () => set(quick.tomorrow) });
    list.push({ id: "eow", label: "End of this week", icon: <CalendarPlus className="h-3.5 w-3.5" />, meta: formatDue(quick.endOfWeek), onSelect: () => set(quick.endOfWeek) });
    list.push({ id: "week", label: "In one week", icon: <CalendarPlus className="h-3.5 w-3.5" />, meta: formatDue(quick.inOneWeek), onSelect: () => set(quick.inOneWeek) });
    return list;
  };
  return (
    <InlinePopover
      label="Change due date"
      onOpenChange={(open) => !open && setCustom(false)}
      trigger={
        row.dueDate ? (
          <span className={cn(pill, "gap-1", overdue && "border-red-500/30 text-red-400 hover:text-red-300")}>
            <CalendarDays className="h-3 w-3" />
            {shortDate(row.dueDate)}
          </span>
        ) : (
          <CalendarDays className="h-3.5 w-3.5" />
        )
      }
      triggerClassName={row.dueDate ? "rounded-full" : ghost}
      placeholder="Try: 24h, 7 days, Feb 9"
      hint={<>⇧ D</>}
      items={build}
      filter={false}
      emptyText="Couldn't read that date"
      width={280}
      footer={({ close }) =>
        custom ? (
          <form
            className="flex items-center gap-2 border-t border-line-strong p-2"
            onSubmit={(event) => {
              event.preventDefault();
              const value = new FormData(event.currentTarget).get("due");
              if (typeof value === "string" && value) {
                set(fromIsoDate(value));
                close();
              }
            }}
          >
            <input
              name="due"
              type="date"
              autoFocus
              defaultValue={row.dueDate?.slice(0, 10) ?? toIsoDate(new Date())}
              onKeyDown={(event) => event.stopPropagation()}
              className="h-7 min-w-0 flex-1 rounded-[5px] border border-line-strong bg-white/[0.03] px-2 text-[12.5px] text-foreground outline-none [color-scheme:dark] focus:border-[#5e6ad2]"
            />
            <button type="submit" className="h-7 rounded-[5px] bg-[#5e6ad2] px-2.5 text-[12px] font-medium text-white hover:bg-[#6c78e0]">
              Set
            </button>
          </form>
        ) : null
      }
    />
  );
}

export function ProjectPopover({ row, board, onOp }: { row: IssueRow; board: Board; onOp: OnOp }) {
  const projects = board.projects.filter((project) => !row.teamId || project.teamIds.length === 0 || project.teamIds.includes(row.teamId) || project.teamId === row.teamId || project.id === row.project?.id);
  const items: ShellItem[] = [
    { id: "none", label: "No project", icon: <Layers className="h-3.5 w-3.5" />, checked: !row.project, onSelect: () => row.project && onOp({ type: "project", projectId: null }) },
    ...projects.map((project) => ({
      id: project.id,
      label: project.name,
      icon: <ProjectGlyph icon={project.icon} color={project.color} size={14} />,
      checked: row.project?.id === project.id,
      onSelect: () => row.project?.id !== project.id && onOp({ type: "project", projectId: project.id }),
    })),
  ];
  return (
    <InlinePopover
      label="Change project"
      trigger={
        row.project ? (
          <span className={cn(pill, "max-w-[160px]")}>
            <ProjectGlyph icon={row.project.icon} color={row.project.color} size={12} className="text-[11px]" />
            <span className="truncate">{row.project.name}</span>
          </span>
        ) : (
          <Layers className="h-3.5 w-3.5" />
        )
      }
      triggerClassName={row.project ? "rounded-full" : ghost}
      placeholder="Add to project..."
      hint={<>⇧ P</>}
      items={items}
      width={260}
    />
  );
}

export function EstimatePopover({ row, scale, onOp }: { row: IssueRow; scale: EstimateScale; onOp: OnOp }) {
  const choices = ESTIMATE_CHOICES[scale] ?? [];
  const labelFor = (value: number) => choices.find((choice) => choice.value === value)?.label ?? String(value);
  if (scale === "none" && row.estimate == null) return null;
  const items: ShellItem[] = [
    { id: "none", label: "No estimate", icon: <Triangle className="h-3 w-3" />, checked: row.estimate == null, onSelect: () => row.estimate != null && onOp({ type: "estimate", value: null }) },
    ...choices.map((choice) => ({
      id: String(choice.value),
      label: scale === "tshirt" ? choice.label : `${choice.label} ${choice.value === 1 ? "point" : "points"}`,
      icon: <Triangle className="h-3 w-3" />,
      checked: row.estimate === choice.value,
      onSelect: () => row.estimate !== choice.value && onOp({ type: "estimate", value: choice.value }),
    })),
  ];
  return (
    <InlinePopover
      label="Change estimate"
      trigger={
        row.estimate != null ? (
          <span className={cn(pill, "gap-1 tabular-nums")}>
            <Triangle className="h-2.5 w-2.5" />
            {labelFor(row.estimate)}
          </span>
        ) : (
          <Triangle className="h-3 w-3" />
        )
      }
      triggerClassName={row.estimate != null ? "rounded-full" : ghost}
      placeholder="Set estimate to..."
      hint={<>⇧ E</>}
      items={items}
      width={220}
    />
  );
}

export function AssigneePopover({ row, board, me, onOp }: { row: IssueRow; board: Board; me: string; onOp: OnOp }) {
  const items: ShellItem[] = [
    { id: "none", label: "No assignee", icon: <UserMinus className="h-3.5 w-3.5" />, checked: !row.assignee, onSelect: () => row.assignee && onOp({ type: "assignee", userId: null }) },
    ...board.members.map((member) => {
      const name = member.name || member.email;
      return {
        id: member.id,
        label: name,
        keywords: member.email,
        icon: <Avatar name={name} size={16} />,
        meta: member.id === me ? "You" : undefined,
        checked: row.assignee?.id === member.id,
        onSelect: () => row.assignee?.id !== member.id && onOp({ type: "assignee", userId: member.id }),
      } satisfies ShellItem;
    }),
  ];
  return (
    <InlinePopover
      label={row.assignee ? `Assignee: ${row.assignee.name}` : "Assign"}
      trigger={row.assignee ? <Avatar name={row.assignee.name} size={18} /> : <span className="inline-block h-[18px] w-[18px] rounded-full border border-dashed border-white/[0.18] hover:border-white/40" />}
      triggerClassName="rounded-full"
      placeholder="Assign to..."
      hint="A"
      items={items}
      align="end"
      width={250}
    />
  );
}

/** Sub-issue progress ring; hover or click opens Linear's "Navigation" popover with a side preview card. */
export function SubIssuesPopover({ row }: { row: IssueRow }) {
  const [open, setOpen] = useState(false);
  const [hover, setHover] = useState<SubIssue | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const children = row.subIssues ?? [];
  const schedule = (next: boolean, delay: number) => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setOpen(next), delay);
  };
  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) setHover(null);
      }}
    >
      <PopoverAnchor asChild>
        <button
          type="button"
          aria-label={`${row.childDone} of ${row.childTotal} sub-issues done`}
          onPointerDown={stopRow}
          onMouseEnter={() => schedule(true, 250)}
          onMouseLeave={() => schedule(false, 200)}
          onClick={(event) => {
            event.preventDefault();
            event.stopPropagation();
            setOpen(!open);
          }}
          className="inline-flex h-5 items-center rounded-full border border-white/[0.08] px-1.5 hover:border-white/[0.16]"
        >
          <ProgressPie done={row.childDone} total={row.childTotal} />
        </button>
      </PopoverAnchor>
      <PopoverContent
        align="end"
        sideOffset={4}
        onOpenAutoFocus={(event) => event.preventDefault()}
        onClick={stopRow}
        onPointerDown={stopRow}
        onMouseEnter={() => schedule(true, 0)}
        onMouseLeave={() => schedule(false, 200)}
        className="relative w-[380px] overflow-visible rounded-lg border border-line-strong bg-surface-overlay p-1 text-[13px] shadow-[0_12px_32px_rgba(0,0,0,0.55)]"
      >
        <div className="px-2.5 pb-1 pt-1.5 text-[11.5px] font-medium text-ink-faint">Navigation</div>
        <div className="px-2.5 pb-1 text-[11.5px] text-ink-faint">
          Sub-issues <span className="tabular-nums">{row.childDone}/{row.childTotal}</span>
        </div>
        {children.length === 0 ? <div className="px-2.5 py-2 text-[12.5px] text-ink-faint">Sub-issues are outside this view.</div> : null}
        {children.map((child) => (
          <Link
            key={child.id}
            href={`/issues/${child.key}`}
            onMouseEnter={() => setHover(child)}
            onFocus={() => setHover(child)}
            className="flex h-8 items-center gap-2 rounded-[5px] px-2.5 text-ink outline-none hover:bg-white/[0.06] hover:text-foreground focus-visible:bg-white/[0.06]"
          >
            <StatusIcon name={child.statusName} />
            <span className="w-[52px] shrink-0 font-mono text-[11.5px] tabular-nums text-ink-muted">{child.key}</span>
            <span className="min-w-0 flex-1 truncate">{child.title}</span>
            <PriorityGlyph priority={child.priority} size={13} />
            {child.assignee ? <Avatar name={child.assignee} size={16} /> : <span className="inline-block h-4 w-4 rounded-full border border-dashed border-white/[0.18]" />}
          </Link>
        ))}
        {hover ? <SubIssuePreview issue={hover} /> : null}
      </PopoverContent>
    </Popover>
  );
}

function PreviewRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-center gap-2">
      <span className="w-[56px] shrink-0 text-ink-faint">{label}</span>
      <span className="flex min-w-0 items-center gap-1.5 truncate text-ink">{children}</span>
    </div>
  );
}

function SubIssuePreview({ issue }: { issue: SubIssue }) {
  return (
    <div className="pointer-events-none absolute right-full top-0 mr-2 w-[260px] space-y-2 rounded-lg border border-line-strong bg-surface-overlay p-3 text-[12.5px] shadow-[0_12px_32px_rgba(0,0,0,0.55)]">
      <div className="font-mono text-[11.5px] text-ink-muted">{issue.key}</div>
      <div className="line-clamp-2 text-[13px] font-medium text-foreground">{issue.title}</div>
      <div className="space-y-1.5 pt-1">
        <PreviewRow label="Status">
          <StatusIcon name={issue.statusName} />
          {issue.statusName}
        </PreviewRow>
        <PreviewRow label="Priority">
          <PriorityGlyph priority={issue.priority} size={13} />
          {PRIORITY_LABEL[issue.priority] ?? "No priority"}
        </PreviewRow>
        <PreviewRow label="Project">
          {issue.project ? (
            <>
              <ProjectGlyph icon={issue.project.icon} color={issue.project.color} size={12} className="text-[11px]" />
              <span className="truncate">{issue.project.name}</span>
            </>
          ) : (
            <span className="text-ink-faint">No project</span>
          )}
        </PreviewRow>
        <PreviewRow label="Assignee">{issue.assignee ?? <span className="text-ink-faint">Unassigned</span>}</PreviewRow>
      </div>
    </div>
  );
}
