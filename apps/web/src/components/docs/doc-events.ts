export const BLOCK_SELECTION_EVENT = "cline-block-selection";

export type BlockSelectionDetail = {
  docId: string;
  blockId: string;
  excerpt: string;
  open?: boolean;
  excerpts?: Record<string, string>;
};

export function publishBlockSelection(detail: BlockSelectionDetail) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent<BlockSelectionDetail>(BLOCK_SELECTION_EVENT, { detail }));
}
