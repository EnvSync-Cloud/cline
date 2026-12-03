export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    // Split from this file so the edge bundle does not pull in postgres.
    const { migrateOnStart } = await import("./instrumentation-node");
    await migrateOnStart();
  }
}
