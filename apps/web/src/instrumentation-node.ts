export async function migrateOnStart(): Promise<void> {
  const { migrateOnBoot } = await import("@cline/db");
  await migrateOnBoot();
}
