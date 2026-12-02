export * from "./github.js";
export * from "./github-api.js";
export * from "./github-auth.js";
export * from "./github-sync.js";
export * from "./betterstack.js";
export * from "./discord.js";
export * from "./slack.js";
export * from "./notify.js";
export * from "./smtp.js";
export * from "./r2.js";
export * from "./oidc.js";
export * from "./fanout.js";
export { installPhase5 } from "./phase5.js";
import { installPhase5 } from "./phase5.js";

installPhase5();
