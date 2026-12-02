import { DeleteObjectCommand, GetObjectCommand, HeadObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { getEnv, WORKSPACE_MEDIA_OWNER_ID, type MediaOwnerType } from "@cline/config";
import { getDb, mediaObjects, snapshotStorage } from "@cline/db";
import { validateWorkspaceImage } from "@cline/helpers";
import { randomUUID } from "node:crypto";
import { mkdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";

export type PresignedUpload = {
  id: string;
  uploadUrl: string;
  objectKey: string;
  headers: Record<string, string>;
};

const DEFAULT_R2_BUCKET_NAME = "cline-media";

type ResolvedR2 = {
  endpoint: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
};

function resolveR2Config(): ResolvedR2 | null {
  const env = getEnv();
  if (!env.R2_ENDPOINT || !env.R2_ACCESS_KEY_ID || !env.R2_SECRET_ACCESS_KEY || !env.R2_BUCKET_NAME) return null;

  let endpoint = env.R2_ENDPOINT.trim();
  let bucket = env.R2_BUCKET_NAME;
  try {
    const url = new URL(endpoint);
    const pathSegment = url.pathname.replace(/^\/+|\/+$/g, "").split("/").filter(Boolean)[0] ?? "";
    endpoint = url.origin;
    if (pathSegment && bucket === DEFAULT_R2_BUCKET_NAME) {
      bucket = pathSegment;
    }
  } catch {
    // Keep the raw endpoint when it is not a parseable URL.
  }

  return {
    endpoint,
    bucket,
    accessKeyId: env.R2_ACCESS_KEY_ID,
    secretAccessKey: env.R2_SECRET_ACCESS_KEY,
  };
}

function client(): S3Client | null {
  const resolved = resolveR2Config();
  if (!resolved) return null;
  return new S3Client({
    region: "auto",
    endpoint: resolved.endpoint,
    forcePathStyle: true,
    requestChecksumCalculation: "WHEN_REQUIRED",
    responseChecksumValidation: "WHEN_REQUIRED",
    credentials: {
      accessKeyId: resolved.accessKeyId,
      secretAccessKey: resolved.secretAccessKey,
    },
  });
}

function objectKey(ownerType: MediaOwnerType, ownerId: string, fileName?: string) {
  const safe = (fileName ?? "file").replace(/[^a-zA-Z0-9._-]/g, "").slice(0, 80) || "file";
  return `${ownerType}/${ownerId}/${randomUUID()}-${safe}`;
}

/** Content-addressed key for editor blobs. The id is the BlockSuite blob hash (base64url SHA-256). */
export const BLOB_KEY_PREFIX = "blobs/";
const BLOB_ID_PATTERN = /^[A-Za-z0-9_-]{16,128}={0,2}$/;

export function isValidBlobId(value: string): boolean {
  return BLOB_ID_PATTERN.test(value);
}

export function blobObjectKey(blobId: string): string {
  if (!isValidBlobId(blobId)) throw new Error("Invalid blob id");
  return `${BLOB_KEY_PREFIX}${blobId.replace(/=+$/, "")}`;
}

/** True when R2 is not configured and uploads go to the local disk instead. */
export function usesLocalStorage(): boolean {
  return resolveR2Config() === null;
}

function localRoot(): string {
  return path.resolve(process.env.LOCAL_UPLOAD_DIR || path.join(process.cwd(), ".local-uploads"));
}

function localPath(objectKey: string): string {
  const root = localRoot();
  const target = path.resolve(root, objectKey);
  if (target !== root && !target.startsWith(root + path.sep)) throw new Error("Invalid object key");
  return target;
}

export async function createPresignedUploadUrl(input: {
  contentType: string;
  ownerType: MediaOwnerType;
  ownerId: string;
  byteSize?: number | null;
  fileName?: string;
  uploadedBy?: string | null;
  /** Editor blob hash. Stores the object under a content-addressed key so it can be fetched by hash. */
  blobId?: string;
}): Promise<PresignedUpload & { exists: boolean }> {
  const resolved = resolveR2Config();
  const s3 = client();
  if (!input.contentType) throw new Error("contentType is required");
  const ownerId = input.ownerType === "workspace" ? WORKSPACE_MEDIA_OWNER_ID : input.ownerId;
  if (input.ownerType === "workspace") validateWorkspaceImage({ contentType: input.contentType, byteSize: input.byteSize });
  else if (input.byteSize && input.byteSize > 25 * 1024 * 1024) throw new Error("File exceeds the 25MB limit");
  const key = input.blobId ? blobObjectKey(input.blobId) : objectKey(input.ownerType, ownerId, input.fileName);
  const uploadUrl =
    resolved && s3
      ? await getSignedUrl(s3, new PutObjectCommand({ Bucket: resolved.bucket, Key: key, ContentType: input.contentType }), { expiresIn: 600 })
      : "";
  const values = {
    objectKey: key,
    contentType: input.contentType,
    byteSize: input.byteSize ?? null,
    sizeBytes: input.byteSize ?? null,
    mime: input.contentType,
    ownerType: input.ownerType,
    ownerId,
    uploadedBy: input.uploadedBy ?? null,
  };
  let media: typeof mediaObjects.$inferSelect | undefined;
  if (input.blobId) {
    // The same bytes always map to the same key, so re-pastes and other docs reuse one row.
    [media] = await getDb()
      .insert(mediaObjects)
      .values(values)
      .onConflictDoUpdate({ target: mediaObjects.objectKey, set: { deletedAt: null } })
      .returning();
  } else {
    [media] = await getDb().insert(mediaObjects).values(values).returning();
  }
  if (!media) throw new Error("Failed to record the upload");
  if (typeof snapshotStorage === "function") void snapshotStorage().catch(() => undefined);
  const exists = input.blobId ? await storedObjectExists(key) : false;
  return {
    id: media.id,
    uploadUrl,
    objectKey: key,
    headers: { "content-type": input.contentType },
    exists,
  };
}

export async function storedObjectExists(objectKey: string): Promise<boolean> {
  const resolved = resolveR2Config();
  const s3 = client();
  if (!resolved || !s3) {
    try {
      return (await stat(localPath(objectKey))).isFile();
    } catch {
      return false;
    }
  }
  try {
    await s3.send(new HeadObjectCommand({ Bucket: resolved.bucket, Key: objectKey }));
    return true;
  } catch {
    return false;
  }
}

export type StoredObject = { body: ReadableStream<Uint8Array>; contentType: string | null; contentLength: number | null };

/** Reads an object through the server so the browser can fetch it same-origin (no bucket CORS needed). */
export async function readStoredObject(objectKey: string): Promise<StoredObject | null> {
  const resolved = resolveR2Config();
  const s3 = client();
  if (!resolved || !s3) {
    try {
      const data = await readFile(localPath(objectKey));
      return { body: Readable.toWeb(Readable.from(data)) as unknown as ReadableStream<Uint8Array>, contentType: null, contentLength: data.byteLength };
    } catch {
      return null;
    }
  }
  try {
    const result = await s3.send(new GetObjectCommand({ Bucket: resolved.bucket, Key: objectKey }));
    if (!result.Body) return null;
    return {
      body: result.Body.transformToWebStream() as ReadableStream<Uint8Array>,
      contentType: result.ContentType ?? null,
      contentLength: result.ContentLength ?? null,
    };
  } catch (error) {
    const name = error instanceof Error ? error.name : "";
    if (name === "NoSuchKey" || name === "NotFound") return null;
    throw error;
  }
}

export async function uploadStoredObject(input: {
  objectKey: string;
  contentType: string;
  body: Buffer | Uint8Array | ArrayBuffer;
}): Promise<void> {
  const resolved = resolveR2Config();
  const s3 = client();
  const body = input.body instanceof ArrayBuffer ? Buffer.from(input.body) : input.body;
  if (!resolved || !s3) {
    const target = localPath(input.objectKey);
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, body);
    return;
  }
  await s3.send(
    new PutObjectCommand({
      Bucket: resolved.bucket,
      Key: input.objectKey,
      ContentType: input.contentType,
      Body: body,
    }),
  );
}

export async function deleteStoredObject(objectKey: string): Promise<{ deleted: boolean; skipped: boolean }> {
  const resolved = resolveR2Config();
  const s3 = client();
  if (!resolved || !s3) {
    try {
      await rm(localPath(objectKey), { force: true });
      return { deleted: true, skipped: false };
    } catch {
      return { deleted: false, skipped: true };
    }
  }
  await s3.send(new DeleteObjectCommand({ Bucket: resolved.bucket, Key: objectKey }));
  return { deleted: true, skipped: false };
}

export async function createPresignedDownloadUrl(objectKey: string): Promise<string> {
  const env = getEnv();
  if (env.R2_PUBLIC_BASE_URL) {
    const base = env.R2_PUBLIC_BASE_URL.replace(/\/$/, "");
    return `${base}/${objectKey.split("/").map(encodeURIComponent).join("/")}`;
  }
  const resolved = resolveR2Config();
  const s3 = client();
  if (!resolved || !s3) throw new Error("Cloudflare R2 is not configured");
  return getSignedUrl(s3, new GetObjectCommand({ Bucket: resolved.bucket, Key: objectKey }), { expiresIn: 300 });
}
