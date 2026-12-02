import { cn } from "@cline/ui";
import Link from "next/link";
import type { ButtonHTMLAttributes, ReactNode } from "react";

/**
 * Linear-parity chrome. Every list/detail page is: a 44px top bar (crumbs left,
 * ghost actions right), then a 36px sub-header (pill tabs left, icon buttons right),
 * then content. 13px text, muted greys, hairline borders, no uppercase labels.
 */
export function TopBar({ children, actions, className }: { children: ReactNode; actions?: ReactNode; className?: string }) {
  return (
    <header className={cn("flex h-11 shrink-0 items-center justify-between gap-3 border-b border-border/70 px-4 text-[13px]", className)}>
      <div className="flex min-w-0 items-center gap-1.5">{children}</div>
      {actions ? <div className="flex shrink-0 items-center gap-1">{actions}</div> : null}
    </header>
  );
}

export function Crumb({ href, children, current }: { href?: string; children: ReactNode; current?: boolean }) {
  const body = <span className={cn("flex min-w-0 items-center gap-1.5 truncate", current ? "font-medium text-foreground" : "text-muted-foreground")}>{children}</span>;
  if (!href) return body;
  return (
    <Link href={href} className="rounded px-1 py-0.5 hover:bg-accent">
      {body}
    </Link>
  );
}

export function CrumbSep() {
  return <span className="text-muted-foreground/60">›</span>;
}

export function SubHeader({ children, actions }: { children: ReactNode; actions?: ReactNode }) {
  return (
    <div className="flex h-10 shrink-0 items-center justify-between gap-3 border-b border-border/70 px-4">
      <div className="flex min-w-0 items-center gap-1">{children}</div>
      {actions ? <div className="flex shrink-0 items-center gap-0.5">{actions}</div> : null}
    </div>
  );
}

export function PillTab({ href, active, children, onClick }: { href?: string; active?: boolean; children: ReactNode; onClick?: () => void }) {
  const className = cn(
    "inline-flex h-6 items-center gap-1.5 rounded-full border px-2.5 text-[12px] font-medium transition-colors",
    active ? "border-border bg-accent text-foreground" : "border-transparent text-muted-foreground hover:border-border/70 hover:text-foreground",
  );
  if (href) {
    return (
      <Link href={href} className={className} aria-current={active ? "page" : undefined}>
        {children}
      </Link>
    );
  }
  return (
    <button type="button" onClick={onClick} className={className} aria-pressed={active}>
      {children}
    </button>
  );
}

export function IconButton({ className, label, children, ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={cn("inline-flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground [&_svg]:h-4 [&_svg]:w-4", className)}
      {...props}
    >
      {children}
    </button>
  );
}

export const ghostButtonClass =
  "inline-flex h-7 items-center gap-1.5 rounded-md px-2 text-[13px] text-muted-foreground transition-colors hover:bg-accent hover:text-foreground disabled:pointer-events-none disabled:opacity-50 [&_svg]:h-3.5 [&_svg]:w-3.5";

export function GhostButton({ className, ...props }: ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type="button" className={cn(ghostButtonClass, className)} {...props} />;
}

export const pillButtonClass =
  "inline-flex h-7 items-center gap-1.5 rounded-full border border-border bg-accent/40 px-3 text-[12px] font-medium text-foreground transition-colors hover:bg-accent disabled:pointer-events-none disabled:opacity-50 [&_svg]:h-3.5 [&_svg]:w-3.5";

export function PillButton({ className, ...props }: ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type="button" className={cn(pillButtonClass, className)} {...props} />;
}

export function Initials({ name, url, size = 18, className }: { name: string | null | undefined; url?: string | null; size?: number; className?: string }) {
  const source = (name || "?").trim();
  const parts = source.split(/[\s@._-]+/).filter(Boolean);
  const letters = ((parts[0]?.[0] ?? "") + (parts[1]?.[0] ?? "") || "?").toUpperCase();
  let hash = 0;
  for (const char of source) hash = (hash * 31 + char.charCodeAt(0)) % 360;
  if (url) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={url} alt="" width={size} height={size} className={cn("shrink-0 rounded-full object-cover", className)} style={{ width: size, height: size }} />;
  }
  return (
    <span
      className={cn("inline-flex shrink-0 items-center justify-center rounded-full font-medium text-white", className)}
      style={{ width: size, height: size, fontSize: Math.max(8, Math.round(size * 0.45)), background: `hsl(${hash} 45% 42%)` }}
      aria-hidden
    >
      {letters.slice(0, size < 20 ? 1 : 2)}
    </span>
  );
}

export function formatLinearDate(value: string | null | undefined, withYear?: boolean): string {
  if (!value) return "";
  const date = new Date(value.length === 10 ? `${value}T00:00:00` : value);
  if (Number.isNaN(date.getTime())) return "";
  const day = date.getDate();
  const suffix = day % 10 === 1 && day !== 11 ? "st" : day % 10 === 2 && day !== 12 ? "nd" : day % 10 === 3 && day !== 13 ? "rd" : "th";
  const month = date.toLocaleString("en-US", { month: "short" });
  const year = withYear ?? date.getFullYear() !== new Date().getFullYear();
  return `${month} ${day}${suffix}${year ? `, ${date.getFullYear()}` : ""}`;
}

export function shortDate(value: string | null | undefined): string {
  if (!value) return "";
  const date = new Date(value);
  return date.toLocaleString("en-US", { month: "short", day: "numeric" });
}
