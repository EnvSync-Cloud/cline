"use client";

import dynamic from "next/dynamic";

const Editor = dynamic(() => import("./blocksuite-editor").then((mod) => mod.BlockSuiteEditor), {
  ssr: false,
  loading: () => <div className="p-4 text-sm text-muted-foreground">Loading editor…</div>,
});

export function BlockSuiteWrapper(props: {
  docId: string;
  ownerType: "doc" | "issue";
  ownerId: string;
  readOnly?: boolean;
}) {
  return (
    <div data-editor-root className="cline-editor overflow-hidden rounded-md border border-border">
      <Editor {...props} />
    </div>
  );
}
