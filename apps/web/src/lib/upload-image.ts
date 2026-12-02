import { WORKSPACE_MEDIA_OWNER_ID } from "@cline/config";

export async function uploadWorkspaceImage(file: File, purpose: "avatar" | "emoji"): Promise<string> {
  const presign = await fetch("/api/uploads/presign", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      contentType: file.type || "application/octet-stream",
      ownerType: "workspace",
      ownerId: WORKSPACE_MEDIA_OWNER_ID,
      byteSize: file.size,
      fileName: file.name,
      purpose,
    }),
  });
  const body = (await presign.json()) as { id?: string; uploadUrl?: string; headers?: Record<string, string>; error?: string };
  if (!presign.ok || !body.id || !body.uploadUrl) throw new Error(body.error ?? "Could not prepare the upload.");
  const uploaded = await fetch(body.uploadUrl, {
    method: "PUT",
    headers: body.headers ?? { "content-type": file.type },
    body: file,
  });
  if (!uploaded.ok) throw new Error("The upload was rejected.");
  return body.id;
}