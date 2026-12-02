import type { MediaOwnerType } from "@cline/config";

export const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;

export type UploadedMedia = { id: string; url: string };

/** Uploads a file through the same-origin upload API (presign, then PUT) and returns a same-origin URL. */
export async function uploadMediaFile(file: File, owner: { ownerType: MediaOwnerType; ownerId: string }): Promise<UploadedMedia> {
  if (file.size > MAX_UPLOAD_BYTES) throw new Error("File exceeds the 25MB limit");
  const contentType = file.type || "application/octet-stream";
  const presign = await fetch("/api/uploads/presign", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ contentType, ownerType: owner.ownerType, ownerId: owner.ownerId, byteSize: file.size, fileName: file.name || "image.png" }),
  });
  const body = (await presign.json().catch(() => null)) as { id?: string; uploadUrl?: string; headers?: Record<string, string>; error?: string } | null;
  if (!presign.ok || !body?.id || !body.uploadUrl) throw new Error(body?.error ?? "Could not prepare the upload");
  const uploaded = await fetch(body.uploadUrl, { method: "PUT", headers: body.headers ?? { "content-type": contentType }, body: file });
  if (!uploaded.ok) {
    const failure = (await uploaded.json().catch(() => null)) as { error?: string } | null;
    throw new Error(failure?.error ?? "The upload was rejected");
  }
  return { id: body.id, url: `/api/media/${body.id}` };
}
