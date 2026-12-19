#!/usr/bin/env node
// Fail when a docs/wiki backtick path does not exist in the repo.
import { existsSync } from "node:fs";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const wiki = path.join(root, "docs", "wiki");
const pathPattern = /\b((?:apps|packages|services|docs|tests)\/[A-Za-z0-9_./()[\]@+-]+)/g;

async function markdownFiles(directory) {
  const found = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) found.push(...(await markdownFiles(full)));
    else if (entry.name.endsWith(".md")) found.push(full);
  }
  return found;
}

function citedPaths(text) {
  const paths = new Set();
  for (const span of text.matchAll(/`([^`\n]+)`/g)) {
    const body = span[1] ?? "";
    for (const match of body.matchAll(pathPattern)) {
      let cited = match[1] ?? "";
      cited = cited.replace(/[),.;:]+$/g, "");
      if (cited.includes("*")) continue;
      if (cited.endsWith("/")) cited = cited.slice(0, -1);
      if (cited) paths.add(cited);
    }
  }
  return paths;
}

const missing = [];
for (const file of await markdownFiles(wiki)) {
  const text = await readFile(file, "utf8");
  for (const cited of citedPaths(text)) {
    if (!existsSync(path.join(root, cited))) {
      missing.push(`${path.relative(root, file)}: ${cited}`);
    }
  }
}

if (missing.length) {
  console.error("Wiki paths that are not in the repo:");
  for (const line of missing) console.error(`  ${line}`);
  process.exit(1);
}

console.log("Wiki paths exist.");
