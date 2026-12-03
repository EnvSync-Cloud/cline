import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import type { FullConfig } from "@playwright/test";
import { createE2ESession, deleteE2ESessions, ROOT, storageStateFor } from "./support/session.mjs";
import { purgeE2EData } from "./support/cleanup.mjs";

export default async function globalSetup(config: FullConfig) {
  const baseURL = config.projects[0]?.use.baseURL ?? "http://localhost:3000";
  await deleteE2ESessions();
  await purgeE2EData();
  const session = await createE2ESession({ hours: 6 });
  const dir = resolve(ROOT, "tests/e2e/.auth");
  mkdirSync(dir, { recursive: true });
  writeFileSync(resolve(dir, "state.json"), JSON.stringify(storageStateFor(session.token, baseURL), null, 2));
  writeFileSync(resolve(dir, "meta.json"), JSON.stringify({ sessionId: session.sessionId, user: session.user }, null, 2));
  process.env.E2E_USER_ID = session.user.id;
  process.env.E2E_USER_EMAIL_RESOLVED = session.user.email;
}
