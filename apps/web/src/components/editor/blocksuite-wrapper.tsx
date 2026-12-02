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
  initialText?: string;
  onLive?: () => void;
  mentions?: { id: string; label: string; kind: "person" | "doc" | "issue" }[];
}) {
  return (
    <div data-editor-root className="cline-editor">
      <Editor {...props} />
    </div>
  );
}
