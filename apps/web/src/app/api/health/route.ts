import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Liveness for Traefik and Dokploy. Does not check Redis or Postgres. */
export function GET() {
  return NextResponse.json({ ok: true });
}
