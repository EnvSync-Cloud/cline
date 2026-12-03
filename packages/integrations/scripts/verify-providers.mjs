import { createHmac } from "node:crypto";
import { listProviders, verifyAirtableMac, verifyHmac, verifySvix } from "../dist/index.js";

const REQUIRED = ["github", "notion", "figma", "gitlab", "google_sheets", "sentry", "dash0", "warp", "cursor_mcp", "datadog", "incident_io", "sumo_logic", "betterstack", "posthog", "jam", "loom", "zendesk", "triggerdev", "discord", "airtable", "vanta", "drata", "coderabbit"];
const providers = listProviders();
const ids = providers.map((provider) => provider.id);
const missing = REQUIRED.filter((id) => !ids.includes(id));
const extra = ids.filter((id) => !REQUIRED.includes(id));
if (missing.length || extra.length || new Set(ids).size !== ids.length) {
  console.error("registry ids", { missing, extra, count: ids.length });
  process.exit(1);
}
const slugs = new Set();
for (const provider of providers) {
  if (!provider.test || !provider.docsUrl || !provider.fields?.length && provider.id !== "posthog" || !provider.capabilities?.length) {
    if (!provider.test || !provider.docsUrl || !Array.isArray(provider.fields) || !provider.capabilities?.length) {
      console.error("incomplete", provider.id);
      process.exit(1);
    }
  }
  if (slugs.has(provider.slug)) {
    console.error("duplicate slug", provider.slug);
    process.exit(1);
  }
  slugs.add(provider.slug);
  for (const field of provider.fields) {
    if (/token|key|secret|password/i.test(field.key) && !field.secret && !/url|id|slug/i.test(field.key)) {
      console.error("secret field not marked", provider.id, field.key);
      process.exit(1);
    }
  }
}
const raw = "{\"ok\":true}";
const secret = "test-secret";
const hex = createHmac("sha256", secret).update(raw).digest("hex");
if (!verifyHmac(raw, `sha256=${hex}`, secret, "sha256", "sha256=")) {
  console.error("hmac vector failed");
  process.exit(1);
}
const macSecret = Buffer.from("airtable-mac-key").toString("base64");
const mac = createHmac("sha256", Buffer.from(macSecret, "base64")).update(raw).digest("base64");
if (!verifyAirtableMac(raw, mac, macSecret)) {
  console.error("airtable mac failed");
  process.exit(1);
}
const id = "msg_1";
const ts = String(Math.floor(Date.now() / 1000));
const whsec = `whsec_${Buffer.from("svix-secret").toString("base64")}`;
const signed = createHmac("sha256", Buffer.from("svix-secret")).update(`${id}.${ts}.${raw}`).digest("base64");
if (!verifySvix(raw, { "svix-id": id, "svix-timestamp": ts, "svix-signature": `v1,${signed}` }, whsec)) {
  console.error("svix vector failed");
  process.exit(1);
}
console.log(`ok ${providers.length} providers`);
