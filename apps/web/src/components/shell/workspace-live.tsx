"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** Refresh open boards and document lists when another client moves or deletes something. */
export function WorkspaceLive() {
  const router = useRouter();

  useEffect(() => {
    let source: EventSource | null = null;
    let timer = 0;
    let pending = false;
    let closed = false;

    const refresh = () => {
      pending = false;
      if (closed || document.hidden) {
        pending = true;
        return;
      }
      router.refresh();
    };

    const schedule = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(refresh, 300);
    };

    const connect = () => {
      if (closed) return;
      source?.close();
      source = new EventSource("/api/live");
      source.onmessage = () => schedule();
      source.onerror = () => {
        source?.close();
        source = null;
        window.clearTimeout(timer);
        timer = window.setTimeout(connect, 5000);
      };
    };

    const onVisible = () => {
      if (!document.hidden && pending) schedule();
    };

    const onPageHide = () => {
      closed = true;
      window.clearTimeout(timer);
      source?.close();
    };

    connect();
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("pagehide", onPageHide);
    return () => {
      closed = true;
      window.clearTimeout(timer);
      source?.close();
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("pagehide", onPageHide);
    };
  }, [router]);

  return null;
}
