/**
 * One-time backfill: write 200px first-frame WebP thumbnails for existing
 * media_objects that do not already have a `thumbs/${objectKey}.webp` object.
 *
 * Never modifies or deletes original objects or database rows.
 *
 * Run from the repo root (loads the root .env):
 *
 *   node packages/config/with-root-env.mjs pnpm --filter web exec tsx scripts/backfill-media-thumbnails.ts
 *   node packages/config/with-root-env.mjs pnpm --filter web exec tsx scripts/backfill-media-thumbnails.ts --dry-run
 */
import { closeDb, getDb, mediaObjects } from "@cline/db";
import { readStoredObject, storedObjectExists } from "@cline/integrations";
import {
  bufferStoredObject,
  isThumbnailableImage,
  storeMediaThumbnail,
  thumbnailObjectKey,
} from "../src/lib/media-thumbnails";

type Failure = { id: string; objectKey: string; reason: string };

function isDryRun(argv: string[]): boolean {
  return argv.includes("--dry-run") || argv.includes("-n");
}

async function main(): Promise<void> {
  const dryRun = isDryRun(process.argv.slice(2));
  const rows = await getDb()
    .select({
      id: mediaObjects.id,
      objectKey: mediaObjects.objectKey,
      contentType: mediaObjects.contentType,
      mime: mediaObjects.mime,
      deletedAt: mediaObjects.deletedAt,
    })
    .from(mediaObjects);

  // Active uploads only — soft-deleted rows are counted, then skipped.
  const scanned = rows.length;
  let generated = 0;
  let skippedExisting = 0;
  let skippedUnsupported = 0;
  let skippedDeleted = 0;
  const failures: Failure[] = [];

  if (dryRun) console.log("Dry run — no thumbnails will be written.\n");

  for (const row of rows) {
    const label = `${row.id} (${row.objectKey})`;
    if (row.deletedAt) {
      skippedDeleted += 1;
      console.log(`skip deleted    ${label}`);
      continue;
    }

    const contentType = row.contentType || row.mime;
    if (!isThumbnailableImage(contentType)) {
      skippedUnsupported += 1;
      console.log(`skip unsupported ${label} [${contentType || "unknown"}]`);
      continue;
    }

    const thumbKey = thumbnailObjectKey(row.objectKey);
    try {
      if (await storedObjectExists(thumbKey)) {
        skippedExisting += 1;
        console.log(`skip exists     ${label}`);
        continue;
      }
    } catch (error) {
      failures.push({
        id: row.id,
        objectKey: row.objectKey,
        reason: `Could not check for an existing thumbnail: ${error instanceof Error ? error.message : String(error)}`,
      });
      console.log(`fail            ${label}`);
      continue;
    }

    if (dryRun) {
      generated += 1;
      console.log(`would generate  ${label}`);
      continue;
    }

    try {
      const original = await readStoredObject(row.objectKey);
      if (!original) {
        failures.push({ id: row.id, objectKey: row.objectKey, reason: "Original object was not found in storage" });
        console.log(`fail            ${label} — original missing`);
        continue;
      }
      const body = await bufferStoredObject(original);
      const thumbnail = await storeMediaThumbnail(row.objectKey, body);
      if (!thumbnail) {
        failures.push({
          id: row.id,
          objectKey: row.objectKey,
          reason: "Thumbnail generation returned null (corrupt or unsupported bytes)",
        });
        console.log(`fail            ${label} — generate returned null`);
        continue;
      }
      generated += 1;
      console.log(`generated       ${label} (${thumbnail.byteLength} bytes)`);
    } catch (error) {
      failures.push({
        id: row.id,
        objectKey: row.objectKey,
        reason: error instanceof Error ? error.message : String(error),
      });
      console.log(`fail            ${label} — ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  console.log("\nThumbnail backfill summary");
  if (dryRun) console.log("Mode:                     dry-run (no writes)");
  console.log(`DB rows scanned:           ${scanned}`);
  console.log(`Thumbnails ${dryRun ? "to generate:     " : "generated:          "}${generated}`);
  console.log(`Skipped (already exists):  ${skippedExisting}`);
  console.log(`Skipped (unsupported):     ${skippedUnsupported}`);
  console.log(`Skipped (deleted):         ${skippedDeleted}`);
  console.log(`Failures:                  ${failures.length}`);
  if (failures.length > 0) {
    console.log("\nFailures:");
    for (const failure of failures) {
      console.log(`  - ${failure.id}`);
      console.log(`    objectKey: ${failure.objectKey}`);
      console.log(`    reason:    ${failure.reason}`);
    }
  }
}

main()
  .catch((error) => {
    console.error(error instanceof Error ? error.stack ?? error.message : error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closeDb().catch(() => undefined);
  });
