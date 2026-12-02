"use client";

import { Initials } from "@/components/linear/chrome";
import { HealthGlyph } from "@/components/linear/glyphs";
import { PulseBody } from "@/components/pulse/pulse-body";
import { usePreferences } from "@/components/providers/preferences-provider";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  Popover,
  PopoverContent,
  PopoverTrigger,
  cn,
  toast,
} from "@cline/ui";
import { Bell, Check, ChevronDown, Layers, MessageCircle, MoreHorizontal } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";

export type PulseSchedule = "daily" | "weekly" | "never";
export type PulseTab = "for-me" | "popular" | "recent";

export type PulseFeedItem = {
  id: string;
  projectId: string;
  projectName: string;
  projectIcon: string | null;
  projectColor: string | null;
  teamId: string | null;
  teamIds: string[];
  authorName: string;
  authorAvatarUrl: string | null;
  health: string;
  bodyMd: string;
  createdAt: string;
  issueCount: number;
  leadId: string | null;
};

export type PulseFilterOption = { id: string; name: string; key?: string; teamIds?: string[] };

const STORAGE_KEY = "cline.pulse.schedule";
const SCHEDULES: { id: PulseSchedule; label: string }[] = [
  { id: "daily", label: "Daily" },
  { id: "weekly", label: "Weekly" },
  { id: "never", label: "Never" },
];
const TABS: { id: PulseTab; label: string }[] = [
  { id: "for-me", label: "For me" },
  { id: "popular", label: "Popular" },
  { id: "recent", label: "Recent" },
];
const HEALTH_COPY: Record<string, { label: string; color: string }> = {
  on_track: { label: "Project on track", color: "#46a758" },
  at_risk: { label: "At risk", color: "#f0a020" },
  off_track: { label: "Off track", color: "#e5484d" },
};
const MENU_CONTENT = "w-52 rounded-lg border-[#2b2c31] bg-[#1c1d20] p-1 text-[#d7d8db] shadow-[0_8px_24px_rgba(0,0,0,0.45)]";
const MENU_ITEM = "h-8 gap-2 rounded-md px-2 text-[13px] text-[#d7d8db] focus:bg-[#26272b] focus:text-[#f0f0f2]";

function isSchedule(value: unknown): value is PulseSchedule {
  return value === "daily" || value === "weekly" || value === "never";
}

function readLocalSchedule(): { frequency: PulseSchedule; confirmed: boolean } | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { frequency?: unknown; confirmed?: unknown };
    if (!isSchedule(parsed.frequency)) return null;
    return { frequency: parsed.frequency, confirmed: parsed.confirmed === true };
  } catch {
    return null;
  }
}

function writeLocalSchedule(frequency: PulseSchedule, confirmed: boolean) {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ frequency, confirmed }));
  } catch {
    /* ignore quota / private mode */
  }
}

function relativeTime(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const seconds = Math.max(0, (Date.now() - date.getTime()) / 1000);
  if (seconds < 45) return "just now";
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.round(hours / 24);
  if (days === 1) return "yesterday";
  if (days < 14) return `${days}d ago`;
  const months = Math.round(days / 30.44);
  if (days < 45) return "a month ago";
  if (months < 12) return `${months} month${months === 1 ? "" : "s"} ago`;
  const years = Math.round(days / 365.25);
  return years <= 1 ? "a year ago" : `${years} years ago`;
}

function startOfDay(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function startOfWeek(now: Date, firstDayOfWeek: number) {
  const today = startOfDay(now);
  const delta = (today.getDay() - firstDayOfWeek + 7) % 7;
  today.setDate(today.getDate() - delta);
  return today;
}

function groupLabel(iso: string, firstDayOfWeek: number): "Today" | "This week" | "Older" {
  const date = new Date(iso);
  if (date >= startOfDay(new Date())) return "Today";
  if (date >= startOfWeek(new Date(), firstDayOfWeek)) return "This week";
  return "Older";
}

function belongsToViewer(item: PulseFeedItem, viewerId: string, viewerTeamIds: Set<string>) {
  if (item.leadId === viewerId) return true;
  if (item.teamId && viewerTeamIds.has(item.teamId)) return true;
  return item.teamIds.some((teamId) => viewerTeamIds.has(teamId));
}

function popularScore(item: PulseFeedItem) {
  const ageHours = Math.max(1, (Date.now() - new Date(item.createdAt).getTime()) / 3_600_000);
  return item.issueCount * 4 + Math.min(item.bodyMd.length, 1200) / 80 + 48 / Math.sqrt(ageHours);
}

export function PulseFeed({
  items,
  viewerId,
  viewerTeamIds,
  hasProjects,
  teams,
  projects,
}: {
  items: PulseFeedItem[];
  viewerId: string;
  viewerTeamIds: string[];
  hasProjects: boolean;
  teams: PulseFilterOption[];
  projects: PulseFilterOption[];
}) {
  const { preferences, updatePreferences } = usePreferences();
  const initialFrequency = isSchedule(preferences.uiState.pulseDigest) ? preferences.uiState.pulseDigest : "daily";
  const initialConfirmed = preferences.uiState.pulseDigestConfirmed === true;

  const [tab, setTab] = useState<PulseTab>("for-me");
  const [frequency, setFrequency] = useState<PulseSchedule>(initialFrequency);
  const [confirmed, setConfirmed] = useState(initialConfirmed);
  const [draftFrequency, setDraftFrequency] = useState<PulseSchedule>(initialFrequency);
  const [teamId, setTeamId] = useState<string | null>(null);
  const [projectId, setProjectId] = useState<string | null>(null);
  const [filterOpen, setFilterOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const syncedLocal = useRef(false);
  useEffect(() => {
    if (syncedLocal.current) return;
    if (preferences.uiState.pulseDigestConfirmed === true) {
      syncedLocal.current = true;
      return;
    }
    const local = readLocalSchedule();
    syncedLocal.current = true;
    if (!local) return;
    setFrequency(local.frequency);
    setDraftFrequency(local.frequency);
    setConfirmed(local.confirmed);
    if (local.confirmed) updatePreferences({ uiState: { pulseDigest: local.frequency, pulseDigestConfirmed: true } });
  }, [preferences.uiState.pulseDigestConfirmed, updatePreferences]);

  const teamSet = useMemo(() => new Set(viewerTeamIds), [viewerTeamIds]);

  function persist(nextFrequency: PulseSchedule, nextConfirmed: boolean, showToast = false) {
    setFrequency(nextFrequency);
    setDraftFrequency(nextFrequency);
    setConfirmed(nextConfirmed);
    writeLocalSchedule(nextFrequency, nextConfirmed);
    updatePreferences({ uiState: { pulseDigest: nextFrequency, pulseDigestConfirmed: nextConfirmed } });
    if (showToast) toast("Pulse schedule saved", "You can always edit your preferences in Pulse Settings");
  }

  const filtered = useMemo(() => {
    const scoped = items.filter((item) => {
      if (teamId && item.teamId !== teamId && !item.teamIds.includes(teamId)) return false;
      if (projectId && item.projectId !== projectId) return false;
      return true;
    });
    if (tab === "for-me") return scoped.filter((item) => belongsToViewer(item, viewerId, teamSet)).sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
    if (tab === "popular") return [...scoped].sort((a, b) => popularScore(b) - popularScore(a) || (a.createdAt < b.createdAt ? 1 : -1));
    return [...scoped].sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
  }, [items, projectId, tab, teamId, teamSet, viewerId]);

  const groups = useMemo(() => {
    const firstDay = preferences.firstDayOfWeek === 0 || preferences.firstDayOfWeek === 6 ? preferences.firstDayOfWeek : 1;
    const out: { label: "Today" | "This week" | "Older"; items: PulseFeedItem[] }[] = [];
    for (const item of filtered) {
      const label = groupLabel(item.createdAt, firstDay);
      const last = out[out.length - 1];
      if (last && last.label === label) last.items.push(item);
      else out.push({ label, items: [item] });
    }
    return out;
  }, [filtered, preferences.firstDayOfWeek]);

  const filterActive = Boolean(teamId || projectId);
  const visibleProjects = projectId || !teamId ? projects : projects.filter((project) => (project.teamIds ?? []).includes(teamId));
  const showWelcome = !confirmed;

  return (
    <section className="flex min-h-screen flex-col bg-[#0f1012]" data-testid="pulse-page">
      <header className="flex h-[44px] shrink-0 items-center justify-between border-b border-[#1f2127] bg-[#0f1012] px-4">
        <h1 className="text-[13px] font-medium text-[#e6e7ec]">Pulse</h1>
        <Popover open={settingsOpen} onOpenChange={setSettingsOpen}>
          <PopoverTrigger asChild>
            <button
              type="button"
              aria-label="Pulse settings"
              className={cn("flex h-7 w-7 items-center justify-center rounded-md text-[#8a8b94] transition-colors hover:bg-white/[0.06] hover:text-[#e6e7ec]", settingsOpen && "bg-white/[0.06] text-[#e6e7ec]")}
            >
              <Bell className="h-4 w-4" />
            </button>
          </PopoverTrigger>
          <PopoverContent align="end" sideOffset={6} className="w-[280px] rounded-xl border border-[#2b2c31] bg-[#1c1d20] p-3 shadow-[0_8px_24px_rgba(0,0,0,0.45)]">
            <p className="text-[13px] font-medium text-[#e6e7ec]">Pulse Settings</p>
            <p className="mt-0.5 text-[12px] text-[#7d7e88]">Summary of Pulse updates delivered straight to your Inbox</p>
            <div className="mt-3 flex items-center justify-between gap-2">
              <span className="text-[12px] text-[#8a8b94]">Frequency</span>
              <ScheduleSelect value={frequency} onChange={(value) => persist(value, true)} />
            </div>
          </PopoverContent>
        </Popover>
      </header>

      <div className="flex h-[40px] shrink-0 items-center gap-1.5 border-b border-[#1f2127] px-4">
        {TABS.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={cn("h-6 rounded-full px-2.5 text-[12px] transition-colors", tab === item.id ? "bg-[#1d1e23] font-medium text-[#e6e7ec]" : "text-[#8a8b94] hover:bg-white/[0.04] hover:text-[#d2d3da]")}
          >
            {item.label}
          </button>
        ))}
        <Popover open={filterOpen} onOpenChange={setFilterOpen}>
          <PopoverTrigger asChild>
            <button
              type="button"
              aria-label="Filter Pulse"
              className={cn("ml-0.5 flex h-7 w-7 items-center justify-center rounded-md text-[#8a8b94] transition-colors hover:bg-white/[0.06] hover:text-[#e6e7ec]", (filterOpen || filterActive) && "bg-white/[0.06] text-[#e6e7ec]")}
            >
              <Layers className="h-3.5 w-3.5" />
            </button>
          </PopoverTrigger>
          <PopoverContent align="start" sideOffset={6} className="w-64 rounded-xl border border-[#2b2c31] bg-[#1c1d20] p-1.5 shadow-[0_8px_24px_rgba(0,0,0,0.45)]">
            <p className="px-2 py-1.5 text-[11px] font-medium uppercase tracking-wide text-[#7d7e88]">Team</p>
            <FilterRow label="All teams" active={!teamId} onSelect={() => { setTeamId(null); setProjectId(null); }} />
            {teams.map((team) => (
              <FilterRow key={team.id} label={team.key ? `${team.key} · ${team.name}` : team.name} active={teamId === team.id} onSelect={() => { setTeamId(team.id); setProjectId(null); }} />
            ))}
            <p className="mt-1 px-2 py-1.5 text-[11px] font-medium uppercase tracking-wide text-[#7d7e88]">Project</p>
            <FilterRow label="All projects" active={!projectId} onSelect={() => setProjectId(null)} />
            {visibleProjects.map((project) => (
              <FilterRow key={project.id} label={project.name} active={projectId === project.id} onSelect={() => setProjectId(project.id)} />
            ))}
          </PopoverContent>
        </Popover>
      </div>

      <div className="mx-auto w-full max-w-[680px] flex-1 px-6 py-8">
        {showWelcome ? (
          <WelcomeCard frequency={draftFrequency} onFrequency={setDraftFrequency} onConfirm={() => persist(draftFrequency, true, true)} />
        ) : null}

        {filtered.length === 0 ? (
          <EmptyState hasProjects={hasProjects} tab={tab} filtered={filterActive} onRecent={() => setTab("recent")} />
        ) : (
          groups.map((group) => (
            <section key={group.label} className={cn(showWelcome ? "mt-10" : "mt-2", "first:mt-0")}>
              <div className="mb-1 flex items-center gap-3">
                <h2 className="shrink-0 text-[12px] text-[#7d7e88]">{group.label}</h2>
                <div className="h-px flex-1 bg-[#1f2127]" />
              </div>
              <ul>
                {group.items.map((item) => (
                  <PulseCard key={item.id} item={item} />
                ))}
              </ul>
            </section>
          ))
        )}
      </div>
    </section>
  );
}

function WelcomeCard({
  frequency,
  onFrequency,
  onConfirm,
}: {
  frequency: PulseSchedule;
  onFrequency: (value: PulseSchedule) => void;
  onConfirm: () => void;
}) {
  return (
    <div className="mb-2 text-center" data-testid="pulse-welcome">
      <div className="relative mx-auto mb-4 flex h-12 w-12 items-center justify-center">
        <div className="absolute inset-0 rounded-full bg-white/10 blur-xl" />
        <svg width="24" height="24" viewBox="0 0 24 24" className="relative text-[#e6e7ec]" aria-hidden>
          <path fill="currentColor" d="M12 1.15 14.2 9.8 22.85 12 14.2 14.2 12 22.85 9.8 14.2 1.15 12 9.8 9.8 12 1.15Z" />
        </svg>
      </div>
      <h2 className="text-[17px] font-semibold tracking-tight text-[#f1f2f6]">Welcome to Pulse</h2>
      <p className="mx-auto mt-1.5 max-w-md text-[13px] leading-relaxed text-[#8a8b94]">Your feed to keep up with your company&apos;s product work, tailored to your needs and interests.</p>
      <div className="mt-6 flex items-center gap-3 rounded-xl border border-[#23242a] bg-[#141518] px-4 py-3.5 text-left">
        <div className="min-w-0 flex-1">
          <p className="text-[13px] font-medium text-[#e6e7ec]">Choose your summary notification frequency</p>
          <p className="mt-0.5 text-[12px] text-[#7d7e88]">Summary of Pulse updates delivered straight to your Inbox</p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <ScheduleSelect value={frequency} onChange={onFrequency} />
          <button
            type="button"
            data-testid="pulse-confirm"
            onClick={onConfirm}
            className="h-7 rounded-md bg-[#5e6ad2] px-2.5 text-[12px] font-medium text-white transition-colors hover:bg-[#6c78e0]"
          >
            Confirm
          </button>
        </div>
      </div>
    </div>
  );
}

function ScheduleSelect({ value, onChange }: { value: PulseSchedule; onChange: (value: PulseSchedule) => void }) {
  const current = SCHEDULES.find((item) => item.id === value)?.label ?? "Daily";
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          className="inline-flex h-7 items-center gap-1 rounded-md border border-[#2b2c31] bg-[#1c1d21] px-2 text-[12px] font-medium text-[#e6e7ec] outline-none hover:bg-[#222327]"
        >
          {current}
          <ChevronDown className="h-3 w-3 text-[#8a8b94]" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-32 rounded-lg border-[#2b2c31] bg-[#1c1d20] p-1">
        {SCHEDULES.map((item) => (
          <DropdownMenuItem key={item.id} className={MENU_ITEM} onSelect={() => onChange(item.id)}>
            <span className="flex-1">{item.label}</span>
            {value === item.id ? <Check className="h-3.5 w-3.5 text-[#8a8b94]" /> : null}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function FilterRow({ label, active, onSelect }: { label: string; active: boolean; onSelect: () => void }) {
  return (
    <button
      type="button"
      onClick={onSelect}
      className={cn("flex h-8 w-full items-center justify-between rounded-md px-2 text-left text-[13px] text-[#d7d8db] hover:bg-[#26272b]", active && "bg-[#26272b]")}
    >
      <span className="truncate">{label}</span>
      {active ? <Check className="h-3.5 w-3.5 shrink-0 text-[#8a8b94]" /> : null}
    </button>
  );
}

function PulseCard({ item }: { item: PulseFeedItem }) {
  const href = `/projects/${item.projectId}`;
  const activityHref = `${href}?tab=activity`;
  const health = HEALTH_COPY[item.health];

  async function copyLink() {
    const url = new URL(href, window.location.origin).toString();
    await navigator.clipboard.writeText(url);
    toast("Link copied");
  }

  return (
    <li className="border-b border-[#1f2127] py-5 last:border-b-0">
      <div className="flex items-start justify-between gap-3">
        <Link href={href} className="min-w-0 truncate text-[14px] font-semibold text-[#f1f2f6] hover:underline">
          {item.projectName}
        </Link>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button type="button" aria-label={`${item.projectName} actions`} className="-mr-1 flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-[#6f7079] hover:bg-white/[0.06] hover:text-[#d2d3da]">
              <MoreHorizontal className="h-4 w-4" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className={MENU_CONTENT}>
            <DropdownMenuItem className={MENU_ITEM} onSelect={() => void copyLink()}>
              Copy link
            </DropdownMenuItem>
            <DropdownMenuItem asChild className={MENU_ITEM}>
              <Link href={href}>Open project</Link>
            </DropdownMenuItem>
            <DropdownMenuItem asChild className={MENU_ITEM}>
              <Link href={activityHref}>Open update</Link>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[12px] text-[#8a8b94]">
        {health ? (
          <span className="inline-flex items-center gap-1 font-medium" style={{ color: health.color }}>
            <HealthGlyph health={item.health} size={13} />
            {health.label}
          </span>
        ) : null}
        <Initials name={item.authorName} url={item.authorAvatarUrl} size={16} />
        <span>{item.authorName}</span>
        <span className="text-[#6f7079]">{relativeTime(item.createdAt)}</span>
      </div>
      <PulseBody markdown={item.bodyMd} />
      <div className="mt-3.5 flex items-center gap-1.5">
        <Link
          href={activityHref}
          aria-label="Comment on this update"
          className="flex h-7 w-7 items-center justify-center rounded-full border border-[#24252a] text-[#8a8b94] transition-colors hover:bg-white/[0.05] hover:text-[#e6e7ec]"
        >
          <MessageCircle className="h-3.5 w-3.5" />
        </Link>
      </div>
    </li>
  );
}

function EmptyState({ hasProjects, tab, filtered, onRecent }: { hasProjects: boolean; tab: PulseTab; filtered: boolean; onRecent: () => void }) {
  return (
    <div className="mt-16 text-center">
      <p className="text-[14px] font-medium text-[#e6e7ec]">{filtered ? "No updates match these filters" : tab === "for-me" ? "No updates for you yet" : "No project updates yet"}</p>
      <p className="mx-auto mt-1.5 max-w-sm text-[13px] leading-relaxed text-[#8a8b94]">
        {filtered
          ? "Try another team or project, or clear the filter."
          : tab === "for-me"
            ? "Updates from projects you lead or your teams will show up here."
            : "Share progress with your workspace by posting an update from a project."}
      </p>
      <div className="mt-4 flex items-center justify-center gap-2">
        {tab === "for-me" && !filtered ? (
          <button type="button" onClick={onRecent} className="h-7 rounded-md border border-[#2b2c31] bg-[#1c1d21] px-2.5 text-[12px] font-medium text-[#e6e7ec] hover:bg-[#222327]">
            Browse Recent
          </button>
        ) : null}
        {hasProjects ? (
          <Link href="/projects" className="inline-flex h-7 items-center rounded-md bg-[#5e6ad2] px-2.5 text-[12px] font-medium text-white hover:bg-[#6c78e0]">
            Browse projects
          </Link>
        ) : (
          <Link href="/projects" className="inline-flex h-7 items-center rounded-md bg-[#5e6ad2] px-2.5 text-[12px] font-medium text-white hover:bg-[#6c78e0]">
            Create a project
          </Link>
        )}
      </div>
    </div>
  );
}
