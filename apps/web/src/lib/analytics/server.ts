import { PostHog } from "posthog-node";
import { DEFAULT_POSTHOG_HOST } from "@cline/config";
import type { AnalyticsEventName, AnalyticsProps } from "./events";

let client: PostHog | null | undefined;
let clientKey = "";

function getClient(): PostHog | null {
  const key = process.env.NEXT_PUBLIC_POSTHOG_KEY?.trim() ?? "";
  if (!key) return null;
  if (client && clientKey === key) return client;
  clientKey = key;
  const host = process.env.NEXT_PUBLIC_POSTHOG_HOST?.trim() || DEFAULT_POSTHOG_HOST;
  try {
    client = new PostHog(key, {
      host,
      flushAt: 1,
      flushInterval: 10_000,
      disableGeoip: true,
      captureMaxRetries: 0,
      fetchRetryCount: 0,
    });
    return client;
  } catch {
    client = null;
    return null;
  }
}

/** Queues one event and flushes in the background. No-ops when PostHog is unset. */
export function captureServerEvent(distinctId: string, name: AnalyticsEventName, props?: AnalyticsProps): void {
  const distinct = distinctId.trim();
  if (!distinct) return;
  const posthog = getClient();
  if (!posthog) return;
  try {
    posthog.capture({ distinctId: distinct, event: name, properties: props });
    void posthog.flush().catch(() => undefined);
  } catch {
    /* analytics is best-effort */
  }
}
