import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

// Next, tsx, and drizzle start in a package directory. They do not read the repo-root .env.
const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const envFile = resolve(root, ".env");

if (existsSync(envFile)) {
  for (let line of readFileSync(envFile, "utf8").split(/\r?\n/)) {
    line = line.trim();
    if (!line || line.startsWith("#")) continue;
    if (line.startsWith("export ")) line = line.slice("export ".length).trim();
    const eq = line.indexOf("=");
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) continue;
    // `next build` must keep NODE_ENV=production. The file is for local development.
    if (key === "NODE_ENV") continue;
    if (process.env[key] !== undefined) continue;
    let value = line.slice(eq + 1).trim();
    if (value.startsWith('"') || value.startsWith("'")) {
      const quote = value[0];
      if (value.endsWith(quote) && value.length >= 2) {
        value = value.slice(1, -1);
        if (quote === '"') value = value.replace(/\\n/g, "\n").replace(/\\r/g, "\r");
      }
    } else {
      const comment = value.search(/(^|\s)#/);
      if (comment !== -1) value = value.slice(0, comment).trim();
    }
    process.env[key] = value;
  }
}

const [command, ...args] = process.argv.slice(2);
if (!command) {
  console.error("with-root-env: missing command");
  process.exit(1);
}

const child = spawn(command, args, { stdio: "inherit", env: process.env });
child.on("error", (error) => {
  console.error(error.message);
  process.exit(1);
});
for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => child.kill(signal));
}
child.on("exit", (code, signal) => {
  if (signal) {
    process.kill(process.pid, signal);
    return;
  }
  process.exit(code ?? 1);
});
