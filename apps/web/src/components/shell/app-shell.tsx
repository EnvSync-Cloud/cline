import type { ReactNode } from "react";
import Link from "next/link";

export function AppShell({ email, children }: { email: string; children: ReactNode }) {
  return (
    <div className="flex min-h-screen bg-background text-foreground">
      <aside className="flex w-56 shrink-0 flex-col border-r border-border bg-sidebar">
        <div className="px-4 py-4 text-sm font-semibold tracking-tight">Cline</div>
        <nav className="flex flex-col gap-0.5 px-2 text-sm">
          <Link href="/" className="rounded-md px-2 py-1.5 text-muted-foreground hover:bg-accent hover:text-foreground">
            Issues
          </Link>
          <Link href="/docs" className="rounded-md px-2 py-1.5 text-muted-foreground hover:bg-accent hover:text-foreground">
            Docs
          </Link>
          <Link href="/search" className="rounded-md px-2 py-1.5 text-muted-foreground hover:bg-accent hover:text-foreground">
            Search
          </Link>
          <Link href="/settings/invites" className="rounded-md px-2 py-1.5 text-muted-foreground hover:bg-accent hover:text-foreground">
            Invites
          </Link>
        </nav>
        <div className="mt-auto space-y-2 px-4 py-3 text-[11px] leading-relaxed text-muted-foreground">
          <p>c new · j/k move · s status · 1–4 set state · ⌘K</p>
          <p className="truncate">{email}</p>
        </div>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">{children}</div>
    </div>
  );
}
