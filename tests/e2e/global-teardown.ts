import { rmSync } from "node:fs";
import { resolve } from "node:path";
import { deleteE2ESessions, ROOT } from "./support/session.mjs";
import { purgeE2EData } from "./support/cleanup.mjs";

export default async function globalTeardown() {
  const purged = await purgeE2EData();
  const sessions = await deleteE2ESessions();
  rmSync(resolve(ROOT, "tests/e2e/.auth"), { recursive: true, force: true });
  console.log(`[e2e] cleanup: sessions=${sessions} ${Object.entries(purged).map(([key, value]) => `${key}=${value}`).join(" ")}`);
}
