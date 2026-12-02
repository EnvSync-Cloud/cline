import { cn } from "@cline/ui";

export type StatusKind = "backlog" | "todo" | "progress" | "done" | "canceled";

export function statusKind(name: string): StatusKind {
  const value = name.toLowerCase();
  if (value.includes("cancel") || value.includes("duplicate")) return "canceled";
  if (value.includes("done") || value.includes("complete") || value.includes("released") || value.includes("shipped")) return "done";
  if (value.includes("progress") || value.includes("review") || value.includes("started") || value.includes("doing")) return "progress";
  if (value.includes("backlog")) return "backlog";
  return "todo";
}

export function StatusIcon({ name, className }: { name: string; className?: string }) {
  const kind = statusKind(name);
  return (
    <svg viewBox="0 0 14 14" aria-hidden className={cn("h-3.5 w-3.5 shrink-0", className)}>
      {kind === "backlog" ? <circle cx="7" cy="7" r="5.5" fill="none" stroke="hsl(var(--ink-muted))" strokeWidth="1.5" strokeDasharray="1.6 1.9" /> : null}
      {kind === "todo" ? <circle cx="7" cy="7" r="5.5" fill="none" stroke="#c9ccd1" strokeWidth="1.5" /> : null}
      {kind === "progress" ? (
        <>
          <circle cx="7" cy="7" r="5.5" fill="none" stroke="#f2c94c" strokeWidth="1.5" />
          <path d="M7 3.5a3.5 3.5 0 0 1 0 7Z" fill="#f2c94c" />
        </>
      ) : null}
      {kind === "done" ? (
        <>
          <circle cx="7" cy="7" r="6.25" fill="#5e6ad2" />
          <path d="m4.4 7.2 1.8 1.8 3.4-3.6" fill="none" stroke="#fff" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
        </>
      ) : null}
      {kind === "canceled" ? (
        <>
          <circle cx="7" cy="7" r="6.25" fill="hsl(var(--ink-faint))" />
          <path d="m4.9 4.9 4.2 4.2m0-4.2-4.2 4.2" stroke="#fff" strokeWidth="1.3" strokeLinecap="round" />
        </>
      ) : null}
    </svg>
  );
}

export function UserDot({ name, className }: { name: string; className?: string }) {
  const initials =
    name
      .split(/[\s@._-]+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase())
      .join("") || "?";
  return (
    <span aria-hidden className={cn("inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-indigo-500/80 text-[8px] font-semibold text-white", className)}>
      {initials}
    </span>
  );
}
