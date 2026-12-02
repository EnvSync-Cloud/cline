import { authorizationServerMetadata } from "@/lib/oauth-metadata";

export const dynamic = "force-dynamic";

export function GET() {
  return Response.json(authorizationServerMetadata(), { headers: { "cache-control": "no-store", "access-control-allow-origin": "*" } });
}

export function OPTIONS() {
  return new Response(null, { status: 204, headers: { "access-control-allow-origin": "*", "access-control-allow-methods": "GET, OPTIONS" } });
}
