import { escapeHtml, setGithubStateCookie } from "@/lib/github-connect";
import { getSession } from "@/lib/auth";
import { buildGithubAppManifest, githubAppRegisterUrl, newGithubStateNonce, signGithubState } from "@cline/integrations";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

/** Admin only. Returns an auto-submitting form that POSTs the GitHub App manifest to GitHub. */
export async function GET(request: Request) {
  const session = await getSession();
  if (!session) return NextResponse.redirect(new URL("/login", request.url));
  if (session.user.role !== "admin") return NextResponse.json({ error: "Only an admin can register the GitHub App." }, { status: 403 });
  const url = new URL(request.url);
  const org = url.searchParams.get("org")?.trim() || null;
  let action: string;
  const nonce = newGithubStateNonce();
  try {
    action = githubAppRegisterUrl(signGithubState("manifest", session.user.id, nonce), org);
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Invalid organization." }, { status: 400 });
  }
  const manifest = JSON.stringify(buildGithubAppManifest({ name: url.searchParams.get("name") ?? undefined }));
  const html = `<!doctype html><html><head><meta charset="utf-8"><title>Registering GitHub App…</title>
<style>body{background:#0f1012;color:#e6e6e6;font:13px/1.5 -apple-system,BlinkMacSystemFont,"Inter",sans-serif;display:grid;place-items:center;height:100vh;margin:0}button{background:#5e6ad2;color:#fff;border:0;border-radius:6px;padding:6px 12px;font:inherit;cursor:pointer}</style></head>
<body><form id="f" method="post" action="${escapeHtml(action)}"><input type="text" name="manifest" value="${escapeHtml(manifest)}" style="display:none">
<p>Taking you to GitHub${org ? ` (${escapeHtml(org)})` : ""} to register the Cline GitHub App…</p><button type="submit">Continue to GitHub</button></form>
<script>document.getElementById("f").submit()</script></body></html>`;
  const response = new NextResponse(html, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "referrer-policy": "no-referrer" } });
  return setGithubStateCookie(response, "manifest", nonce);
}
