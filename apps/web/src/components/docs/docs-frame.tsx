"use client";

import { usePathname, useSearchParams } from "next/navigation";
import type { ReactNode } from "react";

/** The doc tree rail belongs to page/folder views; the /docs index is a Linear-style table. */
export function DocsFrame({ tree, children }: { tree: ReactNode; children: ReactNode }) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const index = pathname === "/docs" && !searchParams.get("folder");
  if (index) return <div className="min-h-full bg-background text-foreground">{children}</div>;
  return (
    <div className="cline-docs flex min-h-full bg-background text-foreground">
      <aside className="sticky top-0 z-10 hidden h-[calc(100dvh-1rem)] w-72 shrink-0 overflow-y-auto border-r border-border bg-sidebar md:block">
        <div className="px-3 py-4">{tree}</div>
      </aside>
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}
