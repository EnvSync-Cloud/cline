"use client";

import { MessageSquarePlus } from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from "react";
import { useDisplayName } from "@/components/providers/preferences-provider";
import { MiniAvatar } from "./doc-avatar";
import type { Draft, Thread } from "./doc-comment-threads";
import { DOC_LANE_CLASS, docColumnClass, docRowClass, hasMarginLane } from "./doc-column-layout";
import { NewCommentCard, ThreadCard } from "./doc-thread-card";

type Rect = { left: number; top: number; width: number; height: number };
type Anchor = { top: number; lines: Rect[] };

const PILL_HEIGHT = 24;
const GAP = 8;

export function findBlock(root: ParentNode, blockId: string): HTMLElement | null {
  return root.querySelector<HTMLElement>(`[data-block-id="${CSS.escape(blockId)}"]`);
}

function measureBlock(rowRect: DOMRect, el: HTMLElement): Anchor {
  const lines = new Map<number, Rect>();
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (!node.nodeValue?.replace(/[\u200b\s]/g, "")) continue;
    range.selectNodeContents(node);
    for (const rect of Array.from(range.getClientRects())) {
      if (rect.width < 1 || rect.height < 1) continue;
      const key = Math.round((rect.top + rect.height / 2) / 6);
      const existing = lines.get(key);
      const left = rect.left - rowRect.left;
      const top = rect.top - rowRect.top;
      if (!existing) lines.set(key, { left, top, width: rect.width, height: rect.height });
      else {
        const right = Math.max(existing.left + existing.width, left + rect.width);
        const bottom = Math.max(existing.top + existing.height, top + rect.height);
        existing.left = Math.min(existing.left, left);
        existing.top = Math.min(existing.top, top);
        existing.width = right - existing.left;
        existing.height = bottom - existing.top;
      }
    }
  }
  let list = Array.from(lines.values()).sort((a, b) => a.top - b.top);
  if (list.length === 0) {
    const rect = el.getBoundingClientRect();
    list = [{ left: rect.left - rowRect.left, top: rect.top - rowRect.top, width: rect.width, height: Math.min(rect.height, 28) }];
  }
  const first = list[0] as Rect;
  return { top: Math.round(first.top + first.height / 2 - PILL_HEIGHT / 2), lines: list };
}

function Measured({ id, onHeight, top, children }: { id: string; onHeight: (id: string, height: number) => void; top: number; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    onHeight(id, el.offsetHeight);
    const observer = new ResizeObserver(() => onHeight(id, el.offsetHeight));
    observer.observe(el);
    return () => observer.disconnect();
  }, [id, onHeight]);
  return (
    <div ref={ref} className="pointer-events-auto absolute left-0 z-20 transition-[top] duration-150 ease-out" style={{ top }}>
      {children}
    </div>
  );
}

type LaneItem = { key: string; top: number; height: number; kind: "pill" | "card" | "draft"; thread?: Thread };

export function DocMarginComments({
  docId,
  threads,
  canComment,
  active,
  draft,
  flash,
  focusId,
  rowRef,
  onActivate,
  onStartComment,
  onCancelDraft,
  onSubmitDraft,
  onReply,
  onResolve,
  children,
}: {
  docId: string;
  threads: Thread[];
  canComment: boolean;
  active: string | null;
  draft: Draft | null;
  flash: string | null;
  focusId: string | null;
  rowRef: RefObject<HTMLDivElement | null>;
  onActivate: (blockId: string | null) => void;
  onStartComment: (blockId: string, excerpt: string) => void;
  onCancelDraft: () => void;
  onSubmitDraft: (body: string) => Promise<void>;
  onReply: (thread: Thread, body: string) => Promise<void>;
  onResolve: (thread: Thread, resolved: boolean) => Promise<void>;
  children: ReactNode;
}) {
  const nameOf = useDisplayName();
  const columnRef = useRef<HTMLDivElement>(null);
  const [anchors, setAnchors] = useState<Record<string, Anchor>>({});
  const [heights, setHeights] = useState<Record<string, number>>({});
  const [hover, setHover] = useState<string | null>(null);
  const [selection, setSelection] = useState<{ blockId: string; excerpt: string; x: number; y: number } | null>(null);
  const lastKey = useRef("");
  const raf = useRef(0);

  const threadIds = useMemo(() => new Set(threads.map((thread) => thread.blockId)), [threads]);
  const idsRef = useRef<string[]>([]);
  idsRef.current = [...threadIds, ...(draft ? [draft.blockId] : [])];

  const measure = useCallback(() => {
    raf.current = 0;
    const row = rowRef.current;
    if (!row) return;
    const rowRect = row.getBoundingClientRect();
    const next: Record<string, Anchor> = {};
    for (const id of idsRef.current) {
      const el = findBlock(row, id);
      if (el) next[id] = measureBlock(rowRect, el);
    }
    const key = JSON.stringify(next);
    if (key === lastKey.current) return;
    lastKey.current = key;
    setAnchors(next);
  }, [rowRef]);

  const schedule = useCallback(() => {
    if (!raf.current) raf.current = requestAnimationFrame(measure);
  }, [measure]);

  useEffect(() => {
    schedule();
  }, [schedule, threads, draft]);

  useEffect(() => {
    const row = rowRef.current;
    const column = columnRef.current;
    if (!row || !column) return;
    const resize = new ResizeObserver(schedule);
    resize.observe(row);
    resize.observe(column);
    const mutation = new MutationObserver(schedule);
    mutation.observe(column, { childList: true, subtree: true, characterData: true });
    window.addEventListener("resize", schedule);
    const timer = window.setInterval(schedule, 1500);
    return () => {
      resize.disconnect();
      mutation.disconnect();
      window.removeEventListener("resize", schedule);
      window.clearInterval(timer);
      if (raf.current) cancelAnimationFrame(raf.current);
      raf.current = 0;
    };
  }, [rowRef, schedule]);

  const onHeight = useCallback((id: string, height: number) => {
    setHeights((current) => (current[id] === height ? current : { ...current, [id]: height }));
  }, []);

  // Clicking anywhere outside the document column and the margin lane collapses the open thread.
  useEffect(() => {
    const onDown = (event: MouseEvent) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      if (target.closest("[data-doc-lane],[data-doc-column],[data-doc-popover],[data-radix-popper-content-wrapper]")) return;
      onActivate(null);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (draft) onCancelDraft();
      else if (active) onActivate(null);
    };
    document.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [active, draft, onActivate, onCancelDraft]);

  // Text selection inside the document offers a small "Comment" affordance below the selection.
  useEffect(() => {
    if (!canComment) return;
    let dragging = false;
    let timer = 0;
    const compute = () => {
      const row = rowRef.current;
      const column = columnRef.current;
      const selected = window.getSelection();
      if (!row || !column || !selected || selected.rangeCount === 0 || selected.isCollapsed) {
        setSelection(null);
        return;
      }
      const range = selected.getRangeAt(0);
      const anchorNode = range.commonAncestorContainer;
      const anchorEl = anchorNode instanceof Element ? anchorNode : anchorNode.parentElement;
      if (!anchorEl || !column.contains(anchorEl) || anchorEl.closest("input,textarea,[data-doc-lane]")) {
        setSelection(null);
        return;
      }
      const startEl = range.startContainer instanceof Element ? range.startContainer : range.startContainer.parentElement;
      const block = startEl?.closest<HTMLElement>("[data-block-id]");
      const text = selected.toString().replace(/\s+/g, " ").trim();
      const blockId = block?.getAttribute("data-block-id");
      if (!blockId || !text) {
        setSelection(null);
        return;
      }
      const rect = range.getBoundingClientRect();
      const rowRect = row.getBoundingClientRect();
      setSelection({
        blockId,
        excerpt: text.slice(0, 240),
        x: Math.min(Math.max(rect.left + rect.width / 2 - rowRect.left, 60), rowRect.width - 60),
        y: rect.bottom - rowRect.top + 8,
      });
    };
    const later = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        if (!dragging) compute();
      }, 120);
    };
    const down = (event: MouseEvent) => {
      if (event.target instanceof Element && event.target.closest("[data-doc-column]")) {
        dragging = true;
        setSelection(null);
      }
    };
    const up = () => {
      if (!dragging) return;
      dragging = false;
      later();
    };
    document.addEventListener("selectionchange", later);
    document.addEventListener("mousedown", down);
    document.addEventListener("mouseup", up);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("selectionchange", later);
      document.removeEventListener("mousedown", down);
      document.removeEventListener("mouseup", up);
    };
  }, [canComment, rowRef]);

  const items = useMemo(() => {
    const list: LaneItem[] = [];
    for (const thread of threads) {
      const anchor = anchors[thread.blockId];
      const expanded = active === thread.blockId;
      if (!anchor && !expanded) continue;
      if (thread.resolved && !expanded) continue;
      const key = `t:${thread.blockId}`;
      list.push({ key, top: anchor ? anchor.top - (expanded ? 2 : 0) : 0, height: expanded ? (heights[key] ?? 140) : PILL_HEIGHT, kind: expanded ? "card" : "pill", thread });
    }
    if (draft) {
      const anchor = anchors[draft.blockId];
      list.push({ key: "draft", top: anchor ? anchor.top - 2 : 0, height: heights.draft ?? 64, kind: "draft" });
    }
    list.sort((a, b) => a.top - b.top);
    let cursor = 0;
    return list.map((item) => {
      const top = Math.max(item.top, cursor);
      cursor = top + item.height + GAP;
      return { ...item, top };
    });
  }, [threads, anchors, active, draft, heights]);

  const laneHeight = items.length > 0 ? (items[items.length - 1] as LaneItem).top + (items[items.length - 1] as LaneItem).height : 0;
  const lane = hasMarginLane({ threads, active, draft });

  const lit = hover ?? null;
  const highlights: { key: string; rects: Rect[]; tone: "amber" | "indigo"; level: "base" | "strong" }[] = [];
  for (const thread of threads) {
    const anchor = anchors[thread.blockId];
    if (!anchor) continue;
    const strong = active === thread.blockId || lit === thread.blockId;
    if (thread.resolved && !strong) continue;
    highlights.push({ key: thread.blockId, rects: anchor.lines, tone: "amber", level: strong ? "strong" : "base" });
  }
  if (draft && anchors[draft.blockId]) highlights.push({ key: "draft", rects: (anchors[draft.blockId] as Anchor).lines, tone: "indigo", level: "strong" });

  return (
    <div ref={rowRef} data-margin-lane={lane ? "true" : "false"} className={docRowClass(lane)} style={{ minHeight: laneHeight > 0 ? laneHeight + 64 : undefined }}>
      <div
        ref={columnRef}
        data-doc-column
        className={docColumnClass(lane)}
        onMouseMove={(event) => {
          for (const node of event.nativeEvent.composedPath()) {
            if (!(node instanceof HTMLElement)) continue;
            const id = node.getAttribute("data-block-id");
            if (id && threadIds.has(id)) {
              setHover(id);
              return;
            }
          }
          setHover(null);
        }}
        onMouseLeave={() => setHover(null)}
        onClick={(event) => {
          for (const node of event.nativeEvent.composedPath()) {
            if (!(node instanceof HTMLElement)) continue;
            const id = node.getAttribute("data-block-id");
            if (id && threadIds.has(id)) {
              onActivate(id);
              return;
            }
          }
          if (active) onActivate(null);
        }}
      >
        {children}
      </div>

      <div className="pointer-events-none absolute inset-0 z-10" aria-hidden={highlights.length === 0}>
        {highlights.map((highlight) =>
          highlight.rects.map((rect, index) => (
            <span
              key={`${highlight.key}:${index}`}
              className={`absolute rounded-[2px] border-b transition-colors duration-150 ${
                highlight.tone === "indigo"
                  ? "border-indigo-400/60 bg-indigo-400/20"
                  : highlight.level === "strong"
                    ? "border-amber-400/80 bg-amber-500/25"
                    : "border-amber-400/50 bg-amber-500/15"
              } ${flash === highlight.key ? "animate-pulse" : ""}`}
              style={{ left: rect.left - 1, top: rect.top, width: rect.width + 2, height: rect.height }}
            />
          )),
        )}
        {selection && !draft ? (
          <button
            type="button"
            data-doc-popover
            className="pointer-events-auto absolute flex -translate-x-1/2 items-center gap-1.5 rounded-full border border-white/[0.1] bg-surface-overlay px-2.5 py-1 text-[12px] text-foreground shadow-lg shadow-black/40 hover:bg-line"
            style={{ left: selection.x, top: selection.y }}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => {
              onStartComment(selection.blockId, selection.excerpt);
              setSelection(null);
              window.getSelection()?.removeAllRanges();
            }}
          >
            <MessageSquarePlus className="h-3.5 w-3.5 text-muted-foreground" />
            Comment
          </button>
        ) : null}
      </div>

      <div data-doc-lane data-doc-id={docId} className={DOC_LANE_CLASS} style={{ height: laneHeight }}>
        {items.map((item) => {
          if (item.kind === "draft") {
            return (
              <Measured key={item.key} id="draft" onHeight={onHeight} top={item.top}>
                <NewCommentCard onSubmit={onSubmitDraft} onCancel={onCancelDraft} />
              </Measured>
            );
          }
          const thread = item.thread as Thread;
          if (item.kind === "card") {
            return (
              <Measured key={item.key} id={item.key} onHeight={onHeight} top={item.top}>
                <ThreadCard
                  thread={thread}
                  canComment={canComment}
                  autoFocus={focusId === thread.blockId}
                  showPreview={!anchors[thread.blockId]}
                  onResolve={(resolved) => onResolve(thread, resolved)}
                  onReply={(body) => onReply(thread, body)}
                  onClose={() => onActivate(null)}
                />
              </Measured>
            );
          }
          const people = Array.from(new Map(thread.comments.map((comment) => [comment.authorId ?? comment.id, nameOf({ name: comment.authorName, email: comment.authorEmail })])).entries()).slice(0, 3);
          return (
            <div key={item.key} className="pointer-events-auto absolute left-0 transition-[top] duration-150 ease-out" style={{ top: item.top }}>
              <button
                type="button"
                aria-label={`${thread.comments.length} comment${thread.comments.length === 1 ? "" : "s"}`}
                onMouseEnter={() => setHover(thread.blockId)}
                onMouseLeave={() => setHover(null)}
                onClick={() => onActivate(thread.blockId)}
                className="flex items-center gap-1.5 rounded-full border border-white/[0.08] bg-white/[0.06] py-[3px] pl-[3px] pr-2 text-[11px] font-medium text-muted-foreground transition-colors hover:bg-white/[0.1] hover:text-foreground"
                style={{ height: PILL_HEIGHT }}
              >
                <span className="flex items-center">
                  {people.map(([seed, name], index) => (
                    <span key={seed} className={index > 0 ? "-ml-1.5" : ""}>
                      <MiniAvatar name={name} seed={seed} size={18} ring />
                    </span>
                  ))}
                </span>
                {thread.comments.length}
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
