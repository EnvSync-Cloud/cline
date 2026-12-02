import { getPublicSnapshot, renderPublishedRoadmap } from "@cline/db";

export const dynamic = "force-dynamic";

export async function GET(request: Request, context: { params: Promise<{ slug: string }> }) {
  const { slug } = await context.params;
  const snapshot = await getPublicSnapshot(slug);
  if (!snapshot) {
    const roadmap = await renderPublishedRoadmap(slug);
    if (!roadmap) return new Response("Not found", { status: 404, headers: { "content-type": "text/plain; charset=utf-8" } });
    return new Response(roadmap.html, {
      headers: { "content-type": "text/html; charset=utf-8", "cache-control": "public, max-age=60" },
    });
  }
  const format = new URL(request.url).searchParams.get("format");
  if (format === "mdx") {
    return new Response(snapshot.mdx, {
      headers: { "content-type": "text/markdown; charset=utf-8", "cache-control": "public, max-age=60" },
    });
  }
  return new Response(snapshot.html, {
    headers: { "content-type": "text/html; charset=utf-8", "cache-control": "public, max-age=60" },
  });
}
