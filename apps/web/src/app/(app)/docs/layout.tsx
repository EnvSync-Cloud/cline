import { DocTree } from "@/components/docs/doc-tree";
import { getSession } from "@/lib/auth";
import { listVisibleTree } from "@cline/db";
import type { ReactNode } from "react";

export const dynamic = "force-dynamic";

export default async function DocsLayout({ children }: { children: ReactNode }) {
  const session = await getSession();
  if (!session) return null;
  const tree = await listVisibleTree(session.user.id);
  return (
    <div className="cline-docs flex min-h-full bg-background text-foreground">
      <aside className="hidden w-72 shrink-0 border-r border-border bg-sidebar md:block">
        <div className="sticky top-0 max-h-screen overflow-y-auto px-3 py-4">
          <DocTree docs={tree.docs} folders={tree.folders} />
        </div>
      </aside>
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}
