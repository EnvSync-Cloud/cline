// TODO: BlockSuite React wrapper + custom R2 upload handler.
// - Mount a pinned BlockSuite editor inside a thin React wrapper.
// - Theme the editor with shadcn CSS tokens.
// - Wire image and attachment blocks to a custom handler that requests a
//   presigned R2 URL from /api/uploads/presign and persists the object key.
// Left for local Grok CLI TeachX. Do not implement BlockSuite or R2 uploads here.

export function BlockSuiteWrapper() {
  return (
    <div className="rounded-md border border-dashed border-neutral-700 p-4 text-sm text-neutral-400">
      BlockSuite editor stub — not implemented.
    </div>
  );
}
