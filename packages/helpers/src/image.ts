export const MAX_LOGO_BYTES = 2 * 1024 * 1024;

const LOGO_MIME = new Set(["image/png", "image/jpeg", "image/webp", "image/gif"]);

/** Server-side check for a workspace logo. The browser crops to 256×256 before upload. */
export function validateWorkspaceImage(input: { contentType: string; byteSize?: number | null }): void {
  const contentType = input.contentType.split(";")[0]?.trim().toLowerCase() ?? "";
  if (!LOGO_MIME.has(contentType)) {
    throw new Error("Logo must be a PNG, JPEG, WEBP, or GIF.");
  }
  if (input.byteSize != null && input.byteSize > MAX_LOGO_BYTES) {
    throw new Error("Logo must be 2MB or smaller.");
  }
}
