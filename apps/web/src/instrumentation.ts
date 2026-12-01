export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  if (process.env.NEXT_PHASE === "phase-production-build") return;
  try {
    const { migrate } = await import("@cline/db");
    await migrate();
  } catch (error) {
    console.error("[web] migration skipped:", error instanceof Error ? error.message : error);
  }
}
