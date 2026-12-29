"use client";

import { usePathname, useSearchParams } from "next/navigation";
import type { ReactNode } from "react";

/** The doc tree rail belongs to page/folder views; the /docs index is a Linear-style table. */
export function DocsFrame({ tree, children }: { tree: ReactNode; children: ReactNode }) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const index = pathname === "/docs" && !searchParams.get("folder");
  if (index) return <div className="h-full min-h-0 flex-1 overflow-y-auto bg-background text-foreground">{children}</div>;
  return (
    <div className="cline-docs flex h-full min-h-0 flex-1 overflow-hidden bg-background text-foreground">
      <aside className="cline-doc-sidebar hidden h-full w-[240px] shrink-0 overflow-y-auto border-r border-sidebar-border bg-sidebar md:block">
        <div className="px-2 py-3">{tree}</div>
      </aside>
      <div className="min-h-0 min-w-0 flex-1 overflow-y-auto">{children}</div>
    </div>
  );
}
