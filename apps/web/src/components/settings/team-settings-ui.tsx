"use client";

import { cn, Emoji } from "@cline/ui";
import { ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

export type TeamLite = { id: string; name: string; key: string; color: string; icon: string | null };

export const teamBase = (key: string) => `/settings/administration/teams/${key}`;

export function TeamBadge({ team, size = 18 }: { team: Pick<TeamLite, "name" | "color" | "icon">; size?: number }) {
  return team.icon ? (
    <span className="flex shrink-0 items-center justify-center rounded" style={{ width: size, height: size, background: `${team.color}33` }}>
      <Emoji value={team.icon} className="text-[11px] leading-none" />
    </span>
  ) : (
    <span className="flex shrink-0 items-center justify-center rounded text-[10px] font-semibold text-white" style={{ width: size, height: size, background: team.color }}>
      {team.name.slice(0, 1).toUpperCase()}
    </span>
  );
}

/** `‹ [icon] Team name` back link to the team's settings overview. */
export function TeamCrumb({ team }: { team: TeamLite }) {
  return (
    <Link href={teamBase(team.key)} className="inline-flex items-center gap-1.5 text-[13px] text-muted-foreground transition-colors hover:text-foreground">
      <ChevronLeft className="h-3.5 w-3.5" />
      <TeamBadge team={team} size={16} />
      <span>{team.name}</span>
    </Link>
  );
}

/** Subpage frame: breadcrumb, title, subtitle, optional right-side actions, then cards. */
export function TeamSubpage({
  team,
  title,
  description,
  actions,
  wide,
  children,
}: {
  team: TeamLite;
  title: string;
  description?: string;
  actions?: ReactNode;
  wide?: boolean;
  children: ReactNode;
}) {
  return (
    <div className={cn("mx-auto w-full px-8 py-8", wide ? "max-w-[1100px]" : "max-w-[680px]")}>
      <TeamCrumb team={team} />
      <div className="mt-5 flex items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-[22px] font-semibold tracking-tight text-foreground">{title}</h1>
          {description ? <p className="mt-1 text-[13px] text-muted-foreground">{description}</p> : null}
        </div>
        {actions ? <div className="flex shrink-0 items-center gap-2">{actions}</div> : null}
      </div>
      <div className={cn("flex flex-col gap-8", wide ? "mt-6" : "mt-8")}>{children}</div>
    </div>
  );
}

/** A fully clickable overview row: icon, title, description, value and chevron. */
export function TeamNavRow({ href, icon, title, description, value }: { href: string; icon: ReactNode; title: string; description: string; value?: string }) {
  return (
    <Link href={href} className="group flex min-h-[56px] items-center gap-3 px-4 py-3 transition-colors hover:bg-white/[0.035] focus-visible:bg-white/[0.05] focus-visible:outline-none">
      <span className="flex h-4 w-4 shrink-0 items-center justify-center text-muted-foreground [&>svg]:h-3.5 [&>svg]:w-3.5">{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="block text-[13px] font-medium text-foreground">{title}</span>
        <span className="mt-0.5 block text-[12px] leading-snug text-muted-foreground">{description}</span>
      </span>
      {value ? <span className="shrink-0 text-[13px] text-muted-foreground">{value}</span> : null}
      <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground/70 transition-colors group-hover:text-foreground" />
    </Link>
  );
}

/** Indented rows hung off a parent row by a vertical hairline with curved ticks. */
export function TreeRows({ children }: { children: ReactNode }) {
  return (
    <div className="relative ml-[22px] border-l border-white/[0.08] pb-1">
      {Array.isArray(children)
        ? children.filter(Boolean).map((child, index) => (
            <div key={index} className="relative pl-5">
              <span aria-hidden className="pointer-events-none absolute -left-px top-[28px] h-3 w-4 -translate-y-full rounded-bl-lg border-b border-l border-white/[0.08]" />
              {child}
            </div>
          ))
        : children}
    </div>
  );
}
