"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { DOC_OUTLINE_NAV_CLASS, DOC_OUTLINE_TICKS_CLASS } from "./doc-column-layout";

type Segment = { text: string; code: boolean };
type OutlineItem = { id: string; level: number; text: string; segments: Segment[] };

const HEADING = /\b(h[123])\b/;
const HEADING_SCROLL_MARGIN = 80;
/** A heading counts as "current" once its top has crossed this line (just under the sticky breadcrumb). */
const ACTIVE_LINE = 96;
const CLOSE_DELAY_MS = 120;
const SMOOTH_LOCK_MS = 700;
const SCAN_DELAY_MS = 120;

function slugify(text: string): string {
  const slug = text
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "");
  return slug || "section";
}

function segmentsOf(root: Element): Segment[] {
  const out: Segment[] = [];
  const push = (text: string, code: boolean) => {
    if (!text) return;
    const last = out[out.length - 1];
    if (last && last.code === code) last.text += text;
    else out.push({ text, code });
  };
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const value = (node.nodeValue ?? "").replace(/[\u200b\ufeff]/g, "");
    if (!value) continue;
    if (node.parentElement?.closest("code")) {
      push(value, true);
      continue;
    }
    // A literal `code` span typed as markdown still reads as a pill.
    value.split(/(`[^`]+`)/).forEach((part) => {
      if (part.length > 2 && part.startsWith("`") && part.endsWith("`")) push(part.slice(1, -1), true);
      else push(part, false);
    });
  }
  if (out[0]) out[0].text = out[0].text.replace(/^\s+/, "");
  const last = out[out.length - 1];
  if (last) last.text = last.text.replace(/\s+$/, "");
  return out.filter((segment) => segment.text);
}

/** Reads the headings straight from the BlockSuite page DOM, and gives each one a stable unique slug id. */
function scan(scope: Element): { items: OutlineItem[]; elements: Map<string, HTMLElement> } {
  const items: OutlineItem[] = [];
  const elements = new Map<string, HTMLElement>();
  const used = new Set<string>();
  for (const block of Array.from(scope.querySelectorAll<HTMLElement>("affine-paragraph[data-block-id]"))) {
    const wrapper = block.querySelector(".affine-paragraph-rich-text-wrapper");
    const match = wrapper ? HEADING.exec(wrapper.className) : null;
    const rich = block.querySelector("rich-text");
    if (!match || !rich) continue;
    const segments = segmentsOf(rich);
    const text = segments.map((segment) => segment.text).join("");
    if (!text.trim()) continue;
    const base = slugify(text);
    let id = base;
    for (let n = 1; used.has(id) || (document.getElementById(id) && document.getElementById(id) !== block); n += 1) id = `${base}-${n}`;
    used.add(id);
    if (block.id !== id) block.id = id;
    block.style.scrollMarginTop = `${HEADING_SCROLL_MARGIN}px`;
    items.push({ id, level: Number(match[1]?.slice(1)), text, segments });
    elements.set(id, block);
  }
  return { items, elements };
}

function sameItems(a: OutlineItem[], b: OutlineItem[]) {
  return a.length === b.length && a.every((item, index) => item.id === b[index]?.id && item.level === b[index]?.level && item.text === b[index]?.text);
}

function Label({ item }: { item: OutlineItem }) {
  return (
    <span className="block min-w-0 truncate">
      {item.segments.map((segment, index) =>
        segment.code ? (
          <code key={index} className="mx-[3px] rounded bg-line-strong px-1.5 py-0.5 font-mono text-[11px] text-ink">
            {segment.text}
          </code>
        ) : (
          <span key={index}>{segment.text}</span>
        ),
      )}
    </span>
  );
}

export function DocOutline() {
  const anchor = useRef<HTMLDivElement>(null);
  const elements = useRef<Map<string, HTMLElement>>(new Map());
  const lockUntil = useRef(0);
  const closeTimer = useRef(0);
  const firstTick = useRef<HTMLButtonElement>(null);
  const card = useRef<HTMLDivElement>(null);
  const [items, setItems] = useState<OutlineItem[]>([]);
  const [active, setActive] = useState<string | null>(null);
  const [open, setOpen] = useState(false);

  // Live headings: the editor mutates its DOM as people type or as sync lands.
  useEffect(() => {
    const scope = anchor.current?.closest("section");
    if (!scope) return;
    let timer = 0;
    const run = () => {
      timer = 0;
      const result = scan(scope);
      elements.current = result.elements;
      setItems((current) => (sameItems(current, result.items) ? current : result.items));
    };
    const schedule = () => {
      if (!timer) timer = window.setTimeout(run, SCAN_DELAY_MS);
    };
    const observer = new MutationObserver((records) => {
      if (records.every((record) => anchor.current?.contains(record.target))) return;
      schedule();
    });
    observer.observe(scope, { childList: true, subtree: true, characterData: true });
    run();
    return () => {
      observer.disconnect();
      window.clearTimeout(timer);
    };
  }, []);

  const measure = useCallback(() => {
    if (Date.now() < lockUntil.current) return;
    const list = Array.from(elements.current.entries());
    if (list.length === 0) return setActive(null);
    let current = list[0]?.[0] ?? null;
    for (const [id, el] of list) {
      if (el.getBoundingClientRect().top <= ACTIVE_LINE) current = id;
      else break;
    }
    // The last sections can never reach the top line, so the end of the page selects the last heading.
    const last = list[list.length - 1];
    const scroller = last ? scrollParent(last[1]) : null;
    if (scroller && scroller.scrollTop > 0 && scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 2) current = last?.[0] ?? current;
    setActive(current);
  }, []);

  // `main` is the scroller here, not window. Scroll events do not bubble, so listen in the capture phase.
  useEffect(() => {
    let frame = 0;
    const onScroll = () => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        measure();
      });
    };
    document.addEventListener("scroll", onScroll, { capture: true, passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      document.removeEventListener("scroll", onScroll, { capture: true });
      window.removeEventListener("resize", onScroll);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [measure]);

  useEffect(() => {
    measure();
  }, [items, measure]);

  // Deep link: scroll to #slug once the editor has rendered it.
  const deepLinked = useRef(false);
  useEffect(() => {
    if (deepLinked.current || items.length === 0) return;
    const hash = decodeURIComponent(window.location.hash.slice(1));
    if (!hash) return;
    const el = elements.current.get(hash);
    if (!el) return;
    deepLinked.current = true;
    el.scrollIntoView({ block: "start" });
  }, [items]);

  const openCard = useCallback(() => {
    window.clearTimeout(closeTimer.current);
    setOpen(true);
  }, []);
  const closeSoon = useCallback(() => {
    window.clearTimeout(closeTimer.current);
    closeTimer.current = window.setTimeout(() => setOpen(false), CLOSE_DELAY_MS);
  }, []);
  useEffect(() => () => window.clearTimeout(closeTimer.current), []);

  useEffect(() => {
    if (!open) return;
    card.current?.querySelector<HTMLElement>("[aria-current='location']")?.scrollIntoView({ block: "nearest" });
  }, [open]);

  const go = useCallback((id: string) => {
    const el = elements.current.get(id);
    if (!el) return;
    lockUntil.current = Date.now() + SMOOTH_LOCK_MS;
    setActive(id);
    el.scrollIntoView({ behavior: "smooth", block: "start" });
    window.history.replaceState(window.history.state, "", `#${id}`);
  }, []);

  const minLevel = useMemo(() => items.reduce((min, item) => Math.min(min, item.level), 3), [items]);
  const topMax = Math.max(minLevel, 2);
  const visible = items.length >= 2;

  return (
    <div ref={anchor} className="pointer-events-none sticky top-12 z-30 hidden h-0 lg:block">
      {visible ? (
        <nav
          aria-label="Document outline"
          className={DOC_OUTLINE_NAV_CLASS}
          onMouseEnter={openCard}
          onMouseLeave={closeSoon}
          onFocus={openCard}
          onBlur={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget as Node | null)) closeSoon();
          }}
          onKeyDown={(event) => {
            if (event.key !== "Escape" || !open) return;
            event.stopPropagation();
            window.clearTimeout(closeTimer.current);
            setOpen(false);
            firstTick.current?.focus({ preventScroll: true });
          }}
        >
          <div className={DOC_OUTLINE_TICKS_CLASS} aria-hidden={open}>
            {items.map((item, index) => {
              const top = item.level <= topMax;
              const on = item.id === active;
              return (
                <button
                  key={item.id}
                  ref={index === 0 ? firstTick : undefined}
                  type="button"
                  tabIndex={index === 0 ? 0 : -1}
                  aria-label={item.text}
                  onClick={() => go(item.id)}
                  className="flex min-h-[6px] shrink basis-5 items-center outline-none focus-visible:[&>span]:bg-white"
                  style={{ paddingLeft: top ? 0 : 3 }}
                >
                  <span
                    className="block rounded-full transition-colors"
                    style={{ width: top ? 14 : 10, height: on ? 2 : 1.5, background: on ? "#ffffff" : "#4a4b50" }}
                  />
                </button>
              );
            })}
          </div>
          {open ? (
            <div
              ref={card}
              className="absolute -left-1.5 -top-1.5 max-h-[calc(100vh-9rem)] min-w-[200px] max-w-[260px] overflow-y-auto rounded-lg border border-line-strong bg-surface-overlay p-3 text-[13px] shadow-[0_8px_24px_rgba(0,0,0,0.45)]"
            >
              <ul className="flex flex-col">
                {items.map((item) => {
                  const on = item.id === active;
                  const nested = item.level > topMax;
                  return (
                    <li key={item.id} style={{ paddingLeft: nested ? 12 : 0 }}>
                      <a
                        href={`#${item.id}`}
                        aria-current={on ? "location" : undefined}
                        onClick={(event) => {
                          event.preventDefault();
                          go(item.id);
                        }}
                        className={`flex h-7 items-center rounded outline-none transition-colors hover:text-ink focus-visible:text-ink ${
                          on ? "text-ink" : nested ? "text-ink-faint" : "text-ink-muted"
                        }`}
                      >
                        <Label item={item} />
                      </a>
                    </li>
                  );
                })}
              </ul>
            </div>
          ) : null}
        </nav>
      ) : null}
    </div>
  );
}

function scrollParent(el: HTMLElement): HTMLElement | null {
  for (let node = el.parentElement; node; node = node.parentElement) {
    const overflow = getComputedStyle(node).overflowY;
    if ((overflow === "auto" || overflow === "scroll") && node.scrollHeight > node.clientHeight + 1) return node;
  }
  return null;
}
