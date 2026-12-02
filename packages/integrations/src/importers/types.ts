import type { ImportMode, ImportSource } from "@cline/config";
import type { ImportStats } from "@cline/helpers";

export type JiraLiveCredentials = { siteUrl: string; email: string; apiToken: string };
export type LinearLiveCredentials = { apiKey: string };

export type ImportRequest = {
  fileText: string;
  fileName?: string;
  actorId: string;
  /** True when the caller had credentials but a file was preferred, or the credentials were incomplete. */
  credentialsProvided?: boolean;
  /** Used only for this run. Never persisted. */
  jira?: JiraLiveCredentials;
  /** Used only for this run. Never persisted. */
  linear?: LinearLiveCredentials;
};

export type Importer = {
  source: ImportSource;
  preview(input: ImportRequest): Promise<ImportStats>;
  run(input: ImportRequest): Promise<ImportStats>;
};

export type ImportRunInput = ImportRequest & { source: ImportSource; mode: ImportMode };
