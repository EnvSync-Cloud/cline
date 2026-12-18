import { eq } from "drizzle-orm";
import { getDb } from "../client.js";
import { docs, issues, publicSnapshots } from "../schema/index.js";
import type { PublicSnapshotRecord } from "../view.js";
import { listPublicDocLinks } from "./doc-links.js";

export type SnapshotLink = { title: string; href: string };

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char] ?? char);
}

function documentShell(title: string, body: string) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${escapeHtml(title)}</title>
<style>
  body { margin: 0; background: #101114; color: #f4f4f5; font: 15px/1.55 ui-sans-serif, system-ui, sans-serif; }
  main { max-width: 720px; margin: 0 auto; padding: 48px 20px 80px; }
  h1 { font-size: 28px; font-weight: 560; letter-spacing: -0.02em; }
  h2 { margin: 28px 0 8px; font-size: 13px; letter-spacing: 0.04em; text-transform: uppercase; color: #a1a1aa; }
  p { white-space: pre-wrap; }
  a { color: inherit; }
  ul { margin: 0; padding-left: 1.1rem; }
  .card { border: 1px solid #2a2c33; border-radius: 8px; padding: 10px 12px; margin-top: 8px; }
  .key { color: #a1a1aa; font-family: ui-monospace, monospace; font-size: 12px; }
</style>
</head>
<body><main>${body}</main></body>
</html>`;
}

function escapeMdxLabel(value: string) {
  return value.replace(/[\\[\]]/g, (char) => `\\${char}`).replace(/</g, "&lt;");
}

function escapeMdxHref(value: string) {
  return value.replace(/[()\s]/g, (char) => encodeURIComponent(char));
}

export function renderDocSnapshot(title: string, plainText: string, related: SnapshotLink[] = []) {
  const paragraphs = plainText
    .split(/\n{2,}/)
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => `<p>${escapeHtml(part)}</p>`)
    .join("");
  const relatedHtml =
    related.length === 0
      ? ""
      : `<h2>Related</h2><ul>${related.map((item) => `<li><a href="${escapeHtml(item.href)}">${escapeHtml(item.title)}</a></li>`).join("")}</ul>`;
  const html = documentShell(title, `<h1>${escapeHtml(title)}</h1>${paragraphs || "<p></p>"}` + relatedHtml);
  const relatedMdx = related.length === 0 ? "" : `\n## Related\n\n${related.map((item) => `- [${escapeMdxLabel(item.title)}](${escapeMdxHref(item.href)})`).join("\n")}\n`;
  const mdx = `# ${title}\n\n${plainText}\n${relatedMdx}`;
  return { html, mdx };
}

export function renderBoardSnapshot(items: { number: number; title: string; state: string }[]) {
  const states = ["Backlog", "Todo", "In Progress", "Done"];
  const columns = states
    .map((state) => {
      const cards = items
        .filter((item) => item.state === state)
        .map((item) => `<div class="card"><div class="key">CLN-${item.number}</div><div>${escapeHtml(item.title)}</div></div>`)
        .join("");
      return `<section class="col"><h2>${escapeHtml(state)}</h2>${cards || '<div class="card">Empty</div>'}</section>`;
    })
    .join("");
  const html = documentShell("Cline board", `<h1>Cline</h1>${columns}`);
  const mdx = ["# Cline", "", ...states.flatMap((state) => [`## ${state}`, "", ...items.filter((item) => item.state === state).map((item) => `- CLN-${item.number} ${item.title}`), ""])].join("\n");
  return { html, mdx };
}

export async function upsertSnapshot(input: { slug: string; title: string; html: string; mdx: string; targetType: "doc" | "board"; docId?: string | null; publishedBy: string | null }) {
  const db = getDb();
  await db
    .insert(publicSnapshots)
    .values({
      slug: input.slug,
      title: input.title,
      html: input.html,
      mdx: input.mdx,
      targetType: input.targetType,
      docId: input.docId ?? null,
      publishedBy: input.publishedBy,
    })
    .onConflictDoUpdate({
      target: publicSnapshots.slug,
      set: {
        title: input.title,
        html: input.html,
        mdx: input.mdx,
        targetType: input.targetType,
        docId: input.docId ?? null,
        publishedBy: input.publishedBy,
        publishedAt: new Date(),
      },
    });
}

export async function publishDocSnapshot(docId: string, publishedBy: string | null) {
  const db = getDb();
  const [doc] = await db.select().from(docs).where(eq(docs.id, docId)).limit(1);
  if (!doc || doc.kind !== "page") throw new Error("Document not found");
  const rendered = renderDocSnapshot(doc.title, doc.plainText, await listPublicDocLinks(doc.id));
  const slug = `doc-${doc.id}`;
  await upsertSnapshot({ slug, title: doc.title, ...rendered, targetType: "doc", docId: doc.id, publishedBy });
  await db.update(docs).set({ visibility: "public", updatedAt: new Date() }).where(eq(docs.id, doc.id));
  return slug;
}

/** Rewrites the stored public HTML when links change. Leaves an internal document alone. */
export async function refreshPublishedDoc(docId: string): Promise<void> {
  const db = getDb();
  const [doc] = await db.select().from(docs).where(eq(docs.id, docId)).limit(1);
  if (!doc || doc.kind !== "page" || doc.visibility !== "public") return;
  const slug = `doc-${doc.id}`;
  const [snap] = await db.select({ publishedBy: publicSnapshots.publishedBy }).from(publicSnapshots).where(eq(publicSnapshots.slug, slug)).limit(1);
  const rendered = renderDocSnapshot(doc.title, doc.plainText, await listPublicDocLinks(doc.id));
  await upsertSnapshot({ slug, title: doc.title, ...rendered, targetType: "doc", docId: doc.id, publishedBy: snap?.publishedBy ?? null });
}

export async function publishBoardSnapshot(publishedBy: string | null) {
  const rows = await getDb().select({ number: issues.number, title: issues.title, state: issues.state }).from(issues);
  const rendered = renderBoardSnapshot(rows);
  await upsertSnapshot({ slug: "board", title: "Cline board", ...rendered, targetType: "board", docId: null, publishedBy });
  return "board";
}

export async function unpublishDoc(docId: string) {
  const slug = `doc-${docId}`;
  const db = getDb();
  await db.delete(publicSnapshots).where(eq(publicSnapshots.slug, slug));
  await db.update(docs).set({ visibility: "internal", updatedAt: new Date() }).where(eq(docs.id, docId));
}

export async function getPublicSnapshot(slug: string): Promise<PublicSnapshotRecord | null> {
  const [row] = await getDb().select().from(publicSnapshots).where(eq(publicSnapshots.slug, slug)).limit(1);
  if (!row) return null;
  return { slug: row.slug, title: row.title, html: row.html, mdx: row.mdx, targetType: row.targetType };
}
