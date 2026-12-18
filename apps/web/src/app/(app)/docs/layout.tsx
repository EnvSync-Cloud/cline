import { DocTree } from "@/components/docs/doc-tree";
import { DocsFrame } from "@/components/docs/docs-frame";
import { getSession } from "@/lib/auth";
import { listVisibleTree } from "@cline/db";
import type { ReactNode } from "react";
import { Suspense } from "react";

export const dynamic = "force-dynamic";

export default async function DocsLayout({ children }: { children: ReactNode }) {
  const session = await getSession();
  if (!session) return null;
  const tree = await listVisibleTree(session.user.id);
  return (
    <Suspense fallback={<div className="min-h-full bg-background" />}>
      <DocsFrame
        tree={
          <Suspense fallback={<p className="px-2 text-xs text-muted-foreground">Loading pages…</p>}>
            <DocTree docs={tree.docs} folders={tree.folders} userId={session.user.id} isAdmin={session.user.role === "admin"} />
          </Suspense>
        }
      >
        {children}
      </DocsFrame>
    </Suspense>
  );
}
