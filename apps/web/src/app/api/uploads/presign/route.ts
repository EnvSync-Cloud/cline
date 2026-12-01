import { NextResponse } from "next/server";

// TODO: Cloudflare R2 presigned upload URL + Postgres object key persistence.
// - Mint a presigned PUT URL so the browser uploads directly to R2.
// - After upload, store the object key in Postgres keyed to the owning doc or issue.
// - Used by the BlockSuite custom upload handler.
// Left for local Grok CLI TeachX. Do not implement R2 or persistence here.

export async function POST(): Promise<NextResponse> {
  return NextResponse.json(
    {
      error: "Not implemented",
      todo: "Cloudflare R2 presigned upload URL + Postgres object key persistence",
    },
    { status: 501 },
  );
}
