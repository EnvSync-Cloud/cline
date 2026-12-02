type DigestRunner = () => Promise<unknown>;

let runner: DigestRunner | null = null;

export function registerDigestRunner(fn: DigestRunner): void {
  runner = fn;
}

export async function runDigestJob(): Promise<unknown> {
  if (!runner) return { ran: false, reason: "digest runner is not registered" };
  return runner();
}
