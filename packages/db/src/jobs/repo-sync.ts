type RepoSyncRunner = () => Promise<unknown>;

let runner: RepoSyncRunner | null = null;

export function registerRepoSyncRunner(fn: RepoSyncRunner): void {
  runner = fn;
}

export async function runRepoSyncJob(): Promise<unknown> {
  if (!runner) return { ran: false, reason: "repo sync runner is not registered" };
  return runner();
}
