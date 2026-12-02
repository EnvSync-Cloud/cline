"use client";

import posthog from "posthog-js";
import type { AnalyticsEventName, AnalyticsProps } from "./events";

const KEY = process.env.NEXT_PUBLIC_POSTHOG_KEY?.trim() ?? "";
const HOST = process.env.NEXT_PUBLIC_POSTHOG_HOST?.trim() || "https://us.i.posthog.com";

let started = false;
let identified = "";
let lastPage = "";
const docEditedAt = new Map<string, number>();

export function analyticsConfigured(): boolean {
  return KEY.length > 0;
}

export function initAnalytics(): void {
  if (started || typeof window === "undefined" || !KEY) return;
  started = true;
  posthog.init(KEY, {
    api_host: HOST,
    capture_pageview: false,
    capture_pageleave: false,
    autocapture: false,
    disable_session_recording: true,
    advanced_disable_feature_flags: true,
    persistence: "localStorage",
    person_profiles: "identified_only",
  });
}

export function identifyAnalytics(user: { id: string; email: string; name: string | null }): void {
  if (!KEY || typeof window === "undefined") return;
  initAnalytics();
  const stamp = `${user.id}\0${user.email}\0${user.name ?? ""}`;
  if (identified === stamp) return;
  identified = stamp;
  posthog.identify(user.id, { email: user.email, name: user.name ?? undefined });
}

export function resetAnalytics(): void {
  identified = "";
  lastPage = "";
  if (!started) return;
  try {
    posthog.reset();
  } catch {
    /* analytics is best-effort */
  }
}

export function captureEvent(name: AnalyticsEventName, props?: AnalyticsProps): void {
  if (!started || !KEY) return;
  try {
    posthog.capture(name, props);
  } catch {
    /* analytics is best-effort */
  }
}

export function capturePageview(pathname: string): void {
  if (!KEY || typeof window === "undefined") return;
  initAnalytics();
  const url = window.location.href;
  const stamp = `${pathname}\0${url}`;
  if (lastPage === stamp) return;
  lastPage = stamp;
  captureEvent("$pageview", { pathname, $current_url: url });
}

/** Collapses a burst of local keystrokes into one doc_edited event. */
export function captureDocEdited(docId: string): void {
  const now = Date.now();
  const previous = docEditedAt.get(docId) ?? 0;
  if (now - previous < 5000) return;
  docEditedAt.set(docId, now);
  captureEvent("doc_edited", { docId });
}
