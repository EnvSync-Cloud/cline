"use client";

import { cn, toast } from "@cline/ui";
import { ArrowRight, ArrowUp, Bell, BookText, Bug, CalendarClock, CircleCheck, GitMerge, GitPullRequest, Lock, MessageSquare, Paperclip, Rocket, ShieldAlert, Siren, Tag, UserPlus, type LucideIcon } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Crumb, PillTab, SubHeader, TopBar, pillButtonClass } from "@/components/linear/chrome";

type Template = {
  title: string;
  description: string;
  categories: string[];
  icon: LucideIcon;
  color: string;
  trigger: { icon: LucideIcon; label: string };
  action: { icon: LucideIcon; label: string };
};

const CATEGORIES = ["Featured", "Engineering", "Triage", "Reporting", "Security", "Support"] as const;

const TEMPLATES: Template[] = [
  {
    title: "Auto-assign new bugs",
    description: "When an issue is labeled Bug, assign it to the team's triage owner and raise its priority.",
    categories: ["Featured", "Triage"],
    icon: Bug,
    color: "#eb5757",
    trigger: { icon: Tag, label: "Label added" },
    action: { icon: UserPlus, label: "Assign" },
  },
  {
    title: "Move to Done on merge",
    description: "When a linked pull request is merged, move the issue to Done and record the release.",
    categories: ["Featured", "Engineering"],
    icon: GitMerge,
    color: "#8b5cf6",
    trigger: { icon: GitPullRequest, label: "PR merged" },
    action: { icon: CircleCheck, label: "Update status" },
  },
  {
    title: "Weekly project digest",
    description: "Every Monday, summarize project health, progress and blockers and post it to Slack.",
    categories: ["Featured", "Reporting"],
    icon: CalendarClock,
    color: "#4cb782",
    trigger: { icon: CalendarClock, label: "Schedule" },
    action: { icon: MessageSquare, label: "Send to Slack" },
  },
  {
    title: "Escalate urgent issues",
    description: "When an issue is marked Urgent, notify the on-call channel and subscribe the team lead.",
    categories: ["Featured", "Support"],
    icon: Siren,
    color: "#f2994a",
    trigger: { icon: ArrowUp, label: "Priority changed" },
    action: { icon: Bell, label: "Notify" },
  },
  {
    title: "Link pull requests to issues",
    description: "When a pull request mentions an issue key, link it and move the issue to In Review.",
    categories: ["Engineering"],
    icon: GitPullRequest,
    color: "#5e6ad2",
    trigger: { icon: GitPullRequest, label: "PR opened" },
    action: { icon: CircleCheck, label: "Update issue" },
  },
  {
    title: "Close stale issues",
    description: "Close issues with no activity for 30 days and leave a comment explaining why.",
    categories: ["Triage"],
    icon: CircleCheck,
    color: "#8a8f98",
    trigger: { icon: CalendarClock, label: "Schedule" },
    action: { icon: CircleCheck, label: "Update status" },
  },
  {
    title: "Restrict security issues",
    description: "When the Security label is added, limit the issue to the security team and notify admins.",
    categories: ["Security"],
    icon: ShieldAlert,
    color: "#eb5757",
    trigger: { icon: Tag, label: "Label added" },
    action: { icon: Lock, label: "Restrict access" },
  },
  {
    title: "Draft release notes",
    description: "When a release ships, collect its completed issues into a release notes document.",
    categories: ["Reporting", "Engineering"],
    icon: Rocket,
    color: "#26b5ce",
    trigger: { icon: Rocket, label: "Release shipped" },
    action: { icon: BookText, label: "Create document" },
  },
];

export function AutomationsHome({ tab, children }: { tab: "mine" | "all"; children?: ReactNode }) {
  const [category, setCategory] = useState<(typeof CATEGORIES)[number]>("Featured");
  const [prompt, setPrompt] = useState("");
  const visible = TEMPLATES.filter((template) => template.categories.includes(category));
  const unavailable = () => toast("Automation builder", "Building automations arrives with the Agent.");

  return (
    <section className="flex min-h-full flex-col text-[13px]">
      <TopBar>
        <Crumb current>Automations</Crumb>
      </TopBar>
      <SubHeader>
        <PillTab href="/automations" active={tab === "mine"}>
          My automations
        </PillTab>
        <PillTab href="/automations?tab=all" active={tab === "all"}>
          All
        </PillTab>
      </SubHeader>
      <div className="mx-auto w-full max-w-[760px] px-6 pb-24 pt-16">
        {tab === "all" && children ? (
          <div className="mb-14">
            <h2 className="mb-3 font-medium">Workspace automations</h2>
            {children}
          </div>
        ) : null}
        <div className="text-center">
          <h1 className="text-[22px] font-semibold tracking-[-0.01em]">Create a new automation</h1>
          <p className="mt-2 text-[14px] text-muted-foreground">Automate manual work for your team and keep your process moving</p>
          <button type="button" className={cn(pillButtonClass, "mt-5")} onClick={unavailable}>
            Start fresh
          </button>
        </div>
        <form
          className="mt-8 rounded-xl border border-border/80 bg-card/60 focus-within:border-border"
          onSubmit={(event) => {
            event.preventDefault();
            unavailable();
          }}
        >
          <textarea
            value={prompt}
            onChange={(event) => setPrompt(event.target.value)}
            rows={2}
            placeholder="Ask Cline to build the automation for you"
            className="block w-full resize-none bg-transparent px-4 pt-3.5 text-[14px] outline-none placeholder:text-muted-foreground/70"
          />
          <div className="flex items-center justify-between px-3 pb-3 pt-1">
            <button type="button" aria-label="Attach" className="inline-flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground" onClick={unavailable}>
              <Paperclip className="h-4 w-4" />
            </button>
            <button type="submit" aria-label="Send" disabled={!prompt.trim()} className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-foreground text-background disabled:bg-accent disabled:text-muted-foreground">
              <ArrowUp className="h-4 w-4" />
            </button>
          </div>
        </form>
        <div className="mt-10 flex flex-wrap items-center gap-1">
          {CATEGORIES.map((item) => (
            <PillTab key={item} active={category === item} onClick={() => setCategory(item)}>
              {item}
            </PillTab>
          ))}
        </div>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          {visible.map((template) => (
            <button key={template.title} type="button" onClick={unavailable} className="flex flex-col rounded-xl border border-border/70 bg-card/50 p-4 text-left transition-colors hover:border-border hover:bg-card">
              <span className="flex h-6 w-6 items-center justify-center rounded-md" style={{ background: `${template.color}26`, color: template.color }}>
                <template.icon className="h-3.5 w-3.5" />
              </span>
              <span className="mt-3 font-medium text-foreground">{template.title}</span>
              <span className="mt-1 line-clamp-2 text-[12px] leading-relaxed text-muted-foreground">{template.description}</span>
              <span className="mt-4 flex items-center gap-1.5 text-[12px] text-muted-foreground">
                <template.trigger.icon className="h-3.5 w-3.5" />
                {template.trigger.label}
                <ArrowRight className="h-3 w-3 opacity-60" />
                <template.action.icon className="h-3.5 w-3.5" />
                {template.action.label}
              </span>
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}
