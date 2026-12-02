"use client";

import { StatusIcon } from "@/components/issues/status-icon";
import { PRIORITY_LABEL, PriorityGlyph, ProjectGlyph } from "@/components/linear/glyphs";
import { ESTIMATE_CHOICES, WORKFLOW_STATES } from "@cline/config/constants";
import { Command, CommandEmpty, CommandInput, CommandItem, CommandList, Dialog, DialogContent, DialogTitle } from "@cline/ui";
import { Check, CircleDot, Delete, Layers, Tag, Triangle, UserMinus, UserPlus, Users } from "lucide-react";
import { useEffect, useState, type ComponentType, type ReactNode } from "react";
import type { BulkOp } from "./bulk";
import { Avatar, KeyCap } from "./parts";
import type { IssueRow, MyIssuesData } from "./types";

export type BulkStep = "root" | "assign" | "status" | "priority" | "project" | "labels" | "estimate" | "team";

export const ROOT_ACTIONS: { step: BulkStep | "unassign"; label: string; icon: ComponentType<{ className?: string }>; keys: string[] }[] = [
  { step: "assign", label: "Assign to...", icon: UserPlus, keys: ["A"] },
  { step: "unassign", label: "Un-assign from me", icon: UserMinus, keys: ["I"] },
  { step: "status", label: "Change status...", icon: CircleDot, keys: ["S"] },
  { step: "priority", label: "Change priority...", icon: PriorityBarsIcon, keys: ["P"] },
  { step: "project", label: "Move to project...", icon: Layers, keys: ["⇧", "P"] },
  { step: "labels", label: "Change or add labels...", icon: Tag, keys: ["L"] },
  { step: "estimate", label: "Set estimate...", icon: Triangle, keys: ["⇧", "E"] },
  { step: "team", label: "Move to a different team...", icon: Users, keys: ["⌘", "⇧", "M"] },
];

function PriorityBarsIcon({ className }: { className?: string }) {
  return <PriorityGlyph priority="high" size={14} className={className} />;
}

const PLACEHOLDER: Record<BulkStep, string> = {
  root: "Type a command or search...",
  assign: "Assign to...",
  status: "Change status to...",
  priority: "Change priority to...",
  project: "Move to project...",
  labels: "Change or add labels...",
  estimate: "Set estimate to...",
  team: "Move to team...",
};

const itemClass = "h-9 gap-2.5 rounded-lg px-2.5 text-[13px] aria-selected:bg-white/[0.07] aria-selected:text-foreground";

function Opt({ value, onSelect, icon, children, trailing }: { value: string; onSelect: () => void; icon?: ReactNode; children: ReactNode; trailing?: ReactNode }) {
  return (
    <CommandItem value={value} onSelect={onSelect} className={itemClass}>
      {icon ? <span className="flex w-4 shrink-0 items-center justify-center text-muted-foreground">{icon}</span> : null}
      <span className="flex-1 truncate">{children}</span>
      {trailing}
    </CommandItem>
  );
}

export function BulkCommandModal({
  step,
  onStepChange,
  rows,
  board,
  userId,
  onRun,
}: {
  step: BulkStep | null;
  onStepChange: (step: BulkStep | null) => void;
  rows: IssueRow[];
  board: MyIssuesData["board"];
  userId: string;
  onRun: (op: BulkOp, close?: boolean) => void;
}) {
  const [query, setQuery] = useState("");
  useEffect(() => setQuery(""), [step]);
  const open = step !== null;
  const current = step ?? "root";
  const states = board.workflow?.states ?? [];
  const scale = ESTIMATE_CHOICES.points;
  const everyHas = (labelId: string) => rows.length > 0 && rows.every((row) => row.labels.some((label) => label.id === labelId));
  const someHas = (labelId: string) => rows.some((row) => row.labels.some((label) => label.id === labelId));

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onStepChange(null)}>
      <DialogContent
        onKeyDown={(event) => {
          if (event.key === "Backspace" && query === "" && current !== "root") {
            event.preventDefault();
            onStepChange("root");
          }
        }}
        className="top-[16%] w-[min(560px,calc(100vw-2rem))] gap-0 overflow-hidden rounded-xl border-white/[0.1] bg-surface-hover p-0 shadow-2xl"
      >
        <DialogTitle className="sr-only">Bulk actions</DialogTitle>
        <Command className="max-h-[460px] rounded-none bg-transparent" loop>
          <div className="flex items-center gap-2 px-3 pt-3">
            <span className="inline-flex h-6 items-center gap-1.5 rounded-md border border-white/[0.1] bg-white/[0.05] pl-2 pr-1.5 text-[12px] font-medium text-foreground">
              {rows.length} {rows.length === 1 ? "issue" : "issues"}
              <Delete className="h-3 w-3 text-muted-foreground" aria-hidden />
            </span>
          </div>
          <CommandInput
            autoFocus
            value={query}
            onValueChange={setQuery}
            placeholder={PLACEHOLDER[current]}
            className="h-10 px-1 text-[14px] placeholder:text-muted-foreground"
          />
          <CommandList className="max-h-[360px] p-1.5">
            {current === "root"
              ? ROOT_ACTIONS.map((action) => (
                  <Opt
                    key={action.step}
                    value={action.label}
                    icon={<action.icon className="h-4 w-4" />}
                    onSelect={() => (action.step === "unassign" ? onRun({ type: "unassign-me" }, true) : onStepChange(action.step))}
                    trailing={
                      <span className="flex items-center gap-1">
                        {action.keys.map((key) => (
                          <KeyCap key={key}>{key}</KeyCap>
                        ))}
                      </span>
                    }
                  >
                    {action.label}
                  </Opt>
                ))
              : null}

            {current === "assign" ? (
              <>
                <Opt value="No assignee unassigned" icon={<UserMinus className="h-4 w-4" />} onSelect={() => onRun({ type: "assignee", userId: null }, true)}>
                  No assignee
                </Opt>
                {board.members.map((member) => {
                  const name = member.name || member.email;
                  return (
                    <Opt key={member.id} value={`${name} ${member.email}`} icon={<Avatar name={name} size={16} />} onSelect={() => onRun({ type: "assignee", userId: member.id }, true)} trailing={member.id === userId ? <span className="text-[11px] text-muted-foreground">You</span> : undefined}>
                      {name}
                    </Opt>
                  );
                })}
              </>
            ) : null}

            {current === "status"
              ? states.length > 0
                ? states.map((state) => (
                    <Opt key={state.id} value={state.name} icon={<StatusIcon name={state.name} />} onSelect={() => onRun({ type: "status", stateId: state.id, name: state.name }, true)}>
                      {state.name}
                    </Opt>
                  ))
                : WORKFLOW_STATES.map((name) => (
                    <Opt key={name} value={name} icon={<StatusIcon name={name} />} onSelect={() => onStepChange(null)}>
                      {name}
                    </Opt>
                  ))
              : null}

            {current === "priority"
              ? (["none", "urgent", "high", "medium", "low"] as const).map((priority) => (
                  <Opt key={priority} value={PRIORITY_LABEL[priority]} icon={<PriorityGlyph priority={priority} size={14} />} onSelect={() => onRun({ type: "priority", priority }, true)} trailing={<KeyCap>{priority === "none" ? "0" : ["urgent", "high", "medium", "low"].indexOf(priority) + 1}</KeyCap>}>
                    {PRIORITY_LABEL[priority]}
                  </Opt>
                ))
              : null}

            {current === "project" ? (
              <>
                <Opt value="No project" icon={<Layers className="h-4 w-4" />} onSelect={() => onRun({ type: "project", projectId: null }, true)}>
                  No project
                </Opt>
                {board.projects.map((project) => (
                  <Opt key={project.id} value={project.name} icon={<ProjectGlyph icon={project.icon} color={project.color} size={14} />} onSelect={() => onRun({ type: "project", projectId: project.id }, true)}>
                    {project.name}
                  </Opt>
                ))}
              </>
            ) : null}

            {current === "labels"
              ? board.labels.map((label) => (
                  <Opt
                    key={label.id}
                    value={label.name}
                    icon={<span className="h-2.5 w-2.5 rounded-full" style={{ background: label.color }} />}
                    onSelect={() => onRun({ type: "label", labelId: label.id, add: !everyHas(label.id) }, false)}
                    trailing={everyHas(label.id) ? <Check className="h-3.5 w-3.5 text-[#8b95f0]" /> : someHas(label.id) ? <span className="text-[11px] text-muted-foreground">Some</span> : undefined}
                  >
                    {label.name}
                  </Opt>
                ))
              : null}

            {current === "estimate" ? (
              <>
                <Opt value="No estimate" icon={<Triangle className="h-3.5 w-3.5" />} onSelect={() => onRun({ type: "estimate", value: null }, true)}>
                  No estimate
                </Opt>
                {scale.map((choice) => (
                  <Opt key={choice.value} value={`${choice.label} points`} icon={<Triangle className="h-3.5 w-3.5" />} onSelect={() => onRun({ type: "estimate", value: choice.value }, true)}>
                    {choice.label} {choice.value === 1 ? "point" : "points"}
                  </Opt>
                ))}
              </>
            ) : null}

            {current === "team"
              ? board.teams.map((team) => (
                  <Opt key={team.id} value={`${team.name} ${team.key}`} icon={<span className="inline-flex h-4 w-4 items-center justify-center rounded text-[8px] font-bold text-white" style={{ background: team.color }}>{team.key.slice(0, 2)}</span>} onSelect={() => onRun({ type: "team", teamId: team.id }, true)} trailing={<span className="text-[11px] text-muted-foreground">{team.key}</span>}>
                    {team.name}
                  </Opt>
                ))
              : null}
            <CommandEmpty className="py-8 text-[13px]">No results.</CommandEmpty>
          </CommandList>
        </Command>
      </DialogContent>
    </Dialog>
  );
}
