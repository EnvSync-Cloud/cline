export const ANALYTICS_EVENTS = [
  "issue_created",
  "issue_updated",
  "issue_moved",
  "cycle_created",
  "cycle_started",
  "cycle_completed",
  "cycle_settings_updated",
  "doc_opened",
  "doc_edited",
  "view_switched",
  "auth_login",
  "auth_logout",
  "oauth_app_created",
  "$pageview",
] as const;

export type AnalyticsEventName = (typeof ANALYTICS_EVENTS)[number];

export type AnalyticsProps = Record<string, string | number | boolean | null>;

export type AnalyticsStatus = {
  configured: boolean;
  clientConfigured: boolean;
  queryConfigured: boolean;
  host: string;
  apiHost: string;
  projectId: string | null;
  missing: string[];
};
