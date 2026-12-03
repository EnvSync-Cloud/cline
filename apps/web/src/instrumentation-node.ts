export async function migrateOnStart(): Promise<void> {
  const { migrate } = await import("@cline/db");
  await migrate();
}
