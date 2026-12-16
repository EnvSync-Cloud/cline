"use client";

import { cn } from "@cline/ui";
import { Menu } from "lucide-react";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";

const NARROW_QUERY = "(max-width: 767px)";

export function useNarrowViewport(): boolean {
  const [narrow, setNarrow] = useState(false);
  useEffect(() => {
    const media = window.matchMedia(NARROW_QUERY);
    const update = () => setNarrow(media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);
  return narrow;
}

/**
 * Phone drawer state. Starts closed, closes on navigation, and stays closed
 * once the viewport is wide enough for the in-flow sidebar.
 */
export function useOverlayDrawer() {
  const narrow = useNarrowViewport();
  const [open, setOpen] = useState(false);
  const panelRef = useRef<HTMLElement | null>(null);
  const openerRef = useRef<HTMLButtonElement | null>(null);
  const pathname = usePathname();

  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!narrow) setOpen(false);
  }, [narrow]);

  useEffect(() => {
    if (!open) return;
    const frame = window.requestAnimationFrame(() => panelRef.current?.focus());
    function onKey(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      // A portaled menu should take the first Escape. The menu is still mounted during capture.
      if (document.querySelector("[data-radix-popper-content-wrapper]")) return;
      const target = event.target;
      if ((target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) && target.value) return;
      event.preventDefault();
      setOpen(false);
    }
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("keydown", onKey, true);
      const opener = openerRef.current;
      if (opener && opener.offsetParent !== null) opener.focus();
    };
  }, [open]);

  return { narrow, open, setOpen, panelRef, openerRef };
}

export function OverlayScrim({ open, label, onClose }: { open: boolean; label: string; onClose: () => void }) {
  if (!open) return null;
  return <button type="button" aria-label={label} className="fixed inset-0 z-40 bg-black/50 md:hidden" onClick={onClose} />;
}

export function OverlayPanel({
  id,
  open,
  narrow,
  panelRef,
  label,
  className,
  style,
  testId,
  onNavigate,
  children,
}: {
  id: string;
  open: boolean;
  narrow: boolean;
  panelRef: RefObject<HTMLElement | null>;
  label: string;
  className?: string;
  style?: { width: number };
  testId?: string;
  onNavigate: () => void;
  children: ReactNode;
}) {
  const closed = narrow && !open;
  return (
    <aside
      id={id}
      ref={panelRef}
      tabIndex={-1}
      aria-label={label}
      data-testid={testId}
      inert={closed ? true : undefined}
      aria-hidden={closed ? true : undefined}
      style={style}
      onClick={(event) => {
        if ((event.target as HTMLElement).closest("a")) onNavigate();
      }}
      className={cn(
        "relative flex shrink-0 flex-col overflow-hidden outline-none md:overflow-visible",
        "max-md:fixed max-md:inset-y-0 max-md:left-0 max-md:z-50 max-md:max-w-[86vw] max-md:pb-[env(safe-area-inset-bottom)] max-md:pt-[env(safe-area-inset-top)] max-md:shadow-2xl max-md:transition-transform max-md:duration-200 max-md:ease-out motion-reduce:transition-none",
        open ? "max-md:translate-x-0" : "max-md:-translate-x-full max-md:pointer-events-none",
        "md:relative md:z-auto md:max-w-none md:translate-x-0 md:pb-0 md:pt-0 md:shadow-none",
        className,
      )}
    >
      {children}
    </aside>
  );
}

export function MobileMenuBar({
  openerRef,
  open,
  controls,
  title,
  onOpen,
  label = "Open menu",
  className,
}: {
  openerRef: RefObject<HTMLButtonElement | null>;
  open: boolean;
  controls: string;
  title: string;
  onOpen: () => void;
  label?: string;
  className?: string;
}) {
  return (
    <div className={cn("shrink-0 border-b border-border/70 bg-background pt-[env(safe-area-inset-top)] md:hidden", className)}>
      <div className="flex h-11 items-center gap-2 px-2">
        <button
          ref={openerRef}
          type="button"
          aria-label={label}
          aria-expanded={open}
          aria-controls={controls}
          onClick={onOpen}
          className="inline-flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground"
        >
          <Menu className="h-4 w-4" />
        </button>
        <span className="min-w-0 flex-1 truncate text-[13px] font-medium">{title}</span>
      </div>
    </div>
  );
}
