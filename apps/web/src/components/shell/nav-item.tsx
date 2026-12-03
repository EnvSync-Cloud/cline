"use client";

import { cn } from "@cline/ui";
import Link from "next/link";
import type { ReactNode } from "react";

export function NavItem({
  href,
  icon,
  label,
  active,
  count,
  nested,
  badge,
  badgeStyle = "count",
  onClick,
}: {
  href?: string;
  icon?: ReactNode;
  label: string;
  active?: boolean;
  count?: number;
  nested?: boolean;
  badge?: number;
  badgeStyle?: "count" | "dot" | "none";
  onClick?: () => void;
}) {
  const className = cn(
    "flex h-7 w-full shrink-0 items-center gap-2 rounded-md px-2 text-left text-[13px] leading-none transition-colors",
    nested && "pl-[34px]",
    active ? "bg-sidebar-accent font-medium text-foreground" : "text-sidebar-foreground hover:bg-sidebar-accent hover:text-foreground",
  );
  const body = (
    <>
      {icon ? <span className={cn("flex h-4 w-4 shrink-0 items-center justify-center", active ? "text-foreground" : "text-muted-foreground")}>{icon}</span> : null}
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {badge && badge > 0 && badgeStyle === "count" ? <span className="min-w-4 rounded bg-muted px-1 text-center text-[10px] font-medium tabular-nums leading-4 text-muted-foreground">{badge}</span> : null}
      {badge && badge > 0 && badgeStyle === "dot" ? <span aria-label={`${badge} unread`} className="mr-1 h-1.5 w-1.5 rounded-full bg-muted-foreground" /> : null}
      {count !== undefined ? <span className="text-[11px] tabular-nums text-muted-foreground">{count}</span> : null}
    </>
  );
  if (!href) {
    return (
      <button type="button" onClick={onClick} className={className}>
        {body}
      </button>
    );
  }
  return (
    <Link href={href} className={className} onClick={onClick}>
      {body}
    </Link>
  );
}
