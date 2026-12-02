import { spawn } from "node:child_process";
import vm from "node:vm";
import type { DeployLanguage } from "@cline/config/constants";

const MAX_SOURCE = 100_000;
const MAX_OUTPUT = 100_000;

export type ScriptResult = {
  ok: boolean;
  exitCode: number;
  stdout: string;
  stderr: string;
};

function clip(value: string): string {
  return value.length > MAX_OUTPUT ? `${value.slice(0, MAX_OUTPUT)}\n…` : value;
}

async function runJavaScript(source: string, payload: unknown, timeoutMs: number): Promise<ScriptResult> {
  const stdout: string[] = [];
  const stderr: string[] = [];
  const sandbox: { payload: unknown; console: { log: (...args: unknown[]) => void; error: (...args: unknown[]) => void }; result?: unknown } = {
    payload,
    console: {
      log: (...args) => stdout.push(args.map((value) => (typeof value === "string" ? value : JSON.stringify(value))).join(" ")),
      error: (...args) => stderr.push(args.map((value) => (typeof value === "string" ? value : JSON.stringify(value))).join(" ")),
    },
  };
  try {
    const script = new vm.Script(`"use strict";\n(async () => {\n${source}\n})()`, { filename: "deploy-script.js" });
    const value: unknown = script.runInNewContext(sandbox, { timeout: timeoutMs });
    if (value && typeof (value as Promise<unknown>).then === "function") {
      await Promise.race([
        value as Promise<unknown>,
        new Promise((_, reject) => {
          setTimeout(() => reject(new Error("Script timed out")), timeoutMs);
        }),
      ]);
    }
    if (sandbox.result !== undefined) stdout.push(typeof sandbox.result === "string" ? sandbox.result : JSON.stringify(sandbox.result));
    return { ok: true, exitCode: 0, stdout: clip(stdout.join("\n")), stderr: clip(stderr.join("\n")) };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Script failed";
    return { ok: false, exitCode: 1, stdout: clip(stdout.join("\n")), stderr: clip([stderr.join("\n"), message].filter(Boolean).join("\n")) };
  }
}

function runShell(source: string, payload: unknown, timeoutMs: number): Promise<ScriptResult> {
  return new Promise((resolve) => {
    const child = spawn("/bin/sh", ["-c", source], {
      cwd: "/tmp",
      env: { PATH: process.env.PATH ?? "/usr/bin:/bin", LANG: "C", HOME: "/tmp" },
      timeout: timeoutMs,
      stdio: ["pipe", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    child.stdout?.on("data", (chunk: Buffer) => {
      stdout = clip(stdout + chunk.toString());
    });
    child.stderr?.on("data", (chunk: Buffer) => {
      stderr = clip(stderr + chunk.toString());
    });
    child.on("error", (error) => resolve({ ok: false, exitCode: 1, stdout, stderr: error.message }));
    child.on("close", (code) => resolve({ ok: code === 0, exitCode: code ?? 1, stdout, stderr }));
    child.stdin?.end(JSON.stringify(payload));
  });
}

/** Admin-authored scripts. JavaScript sees only `payload` and `console`. Shell gets a stripped environment and the payload on stdin. */
export async function executeScript(input: { language: DeployLanguage; source: string; payload: unknown; timeoutMs?: number }): Promise<ScriptResult> {
  const source = input.source ?? "";
  if (!source.trim()) throw new Error("Script is empty.");
  if (source.length > MAX_SOURCE) throw new Error("Script is too long.");
  const timeoutMs = Math.min(Math.max(input.timeoutMs ?? 15_000, 1_000), 60_000);
  if (input.language === "javascript") return runJavaScript(source, input.payload, timeoutMs);
  if (input.language === "shell") return runShell(source, input.payload, timeoutMs);
  throw new Error("Unsupported script language.");
}
