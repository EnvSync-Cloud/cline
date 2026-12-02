export const RELEASE_ENVIRONMENTS = ["dev", "staging", "prod"] as const;
export type ReleaseEnvironment = (typeof RELEASE_ENVIRONMENTS)[number];

/** Named environment from a workflow state, script name, or deploy stdout. Ignores the generic trigger `workflow_stage`. */
export function inferReleaseEnvironment(text: string): ReleaseEnvironment | null {
  const value = text.toLowerCase();
  if (/\bprod(uction)?\b/.test(value)) return "prod";
  if (/\bstaging\b/.test(value) || /\bstage\b/.test(value)) return "staging";
  if (/\bdev(elop(ment)?)?\b/.test(value)) return "dev";
  return null;
}

export function environmentFromCategory(category: string | null | undefined): ReleaseEnvironment {
  const value = (category ?? "").toLowerCase();
  if (/(complete|done|released)/.test(value)) return "prod";
  if (/(start|progress|indeterminate)/.test(value)) return "staging";
  return "dev";
}

export function classifyDeployEnvironment(input: {
  stateName?: string | null;
  category?: string | null;
  scriptName?: string | null;
  stdout?: string | null;
}): ReleaseEnvironment {
  const named = inferReleaseEnvironment([input.stateName, input.scriptName, (input.stdout ?? "").slice(0, 240)].filter(Boolean).join(" "));
  if (named) return named;
  if (input.category) return environmentFromCategory(input.category);
  return "dev";
}

export function currentReleaseEnvironment(events: { environment: ReleaseEnvironment; status: string }[]): ReleaseEnvironment | null {
  if (events.length === 0) return null;
  const rank = (environment: ReleaseEnvironment) => RELEASE_ENVIRONMENTS.indexOf(environment);
  const succeeded = events.filter((event) => event.status === "succeeded");
  const pool = succeeded.length > 0 ? succeeded : events;
  return pool.reduce((best, event) => (rank(event.environment) > rank(best) ? event.environment : best), pool[0]?.environment ?? "dev");
}
