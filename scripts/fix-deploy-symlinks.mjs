import { lstatSync, readFileSync, readdirSync, readlinkSync, symlinkSync, unlinkSync } from "node:fs";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";

// `pnpm deploy` links the deployed package back at the workspace checkout.
// Rewrite that link so the deploy directory can be copied into a runtime image.
const root = resolve(process.argv[2] ?? "");
if (!root || process.argv.length < 3) {
  console.error("usage: node scripts/fix-deploy-symlinks.mjs <deploy-dir>");
  process.exit(1);
}

const rootPkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8")).name;
if (typeof rootPkg !== "string" || rootPkg.length === 0) {
  console.error(`deploy directory has no package name: ${root}`);
  process.exit(1);
}

function insideRoot(target) {
  return target === root || target.startsWith(root + sep);
}

function packageNameAt(linkPath) {
  const base = basename(linkPath);
  const parent = basename(dirname(linkPath));
  return parent.startsWith("@") ? `${parent}/${base}` : base;
}

function retarget(linkPath, target) {
  const next = relative(dirname(linkPath), target) || ".";
  unlinkSync(linkPath);
  symlinkSync(next, linkPath);
  console.log(`repointed ${linkPath} -> ${next}`);
}

function walk(dir) {
  let entries;
  try {
    entries = readdirSync(dir);
  } catch {
    return;
  }
  for (const name of entries) {
    const linkPath = join(dir, name);
    let stat;
    try {
      stat = lstatSync(linkPath);
    } catch {
      continue;
    }
    if (stat.isSymbolicLink()) {
      const raw = readlinkSync(linkPath);
      const target = resolve(dirname(linkPath), raw);
      if (!insideRoot(target)) {
        if (packageNameAt(linkPath) !== rootPkg) {
          throw new Error(`Deploy symlink escapes ${root}: ${linkPath} -> ${raw}`);
        }
        retarget(linkPath, root);
        continue;
      }
      if (isAbsolute(raw)) retarget(linkPath, target);
      continue;
    }
    if (stat.isDirectory()) walk(linkPath);
  }
}

walk(root);
