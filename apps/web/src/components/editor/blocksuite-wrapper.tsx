"use client";

import dynamic from "next/dynamic";

const Editor = dynamic(() => import("./blocksuite-editor").then((mod) => mod.BlockSuiteEditor), {
  ssr: false,
  loading: () => <div className="min-h-8" aria-hidden />,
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
