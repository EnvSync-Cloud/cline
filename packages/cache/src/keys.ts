export function workspaceSettings(): string {
  return "workspace:settings";
}

export function userPreferences(userId: string): string {
  return `user:preferences:${userId}`;
}

export function customEmojis(): string {
  return "custom:emojis";
}

export function docTextKey(docId: string): string {
  return `doc:text:${docId}`;
}

export function issueChannel(issueId: string): string {
  return `issue:${issueId}`;
}

export function inboxChannel(userId: string): string {
  return `inbox:${userId}`;
}

export function workspaceChannel(): string {
  return "cline:workspace";
}

/**
 * `scope` isolates permission-sensitive result sets (pass the user id).
 * v2 is the filtered issue/doc hit, with key, status, folder, and snippet fields.
 */
export function searchResultKey(query: string, scope = "all"): string {
  const normalized = query.trim().toLowerCase().replace(/\s+/g, " ");
  return `search:v2:${scope}:${normalized}`;
}
