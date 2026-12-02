import { listViews } from "@cline/db";
import Link from "next/link";

export const dynamic = "force-dynamic";

export default async function ViewsPage() {
  const views = await listViews();
  const builtins = [
    { href: "/", name: "All issues", detail: "Every board" },
    { href: "/?scope=active", name: "Active", detail: "Todo and In Progress" },
    { href: "/?scope=mine", name: "My issues", detail: "Assigned to you" },
  ];
  return (
    <section className="min-h-screen">
      <header className="flex h-12 items-center border-b border-border px-4">
        <h1 className="text-sm font-medium">Views</h1>
      </header>
      <div className="mx-auto max-w-3xl px-6 py-6">
        <p className="mb-4 text-xs text-muted-foreground">Open a view, or save the current board filters with Save view on the issue board.</p>
        <ul className="flex flex-col">
          {builtins.map((view) => (
            <li key={view.href} className="border-b border-border py-3">
              <Link href={view.href} className="text-sm hover:underline">
                {view.name}
              </Link>
              <p className="text-xs text-muted-foreground">{view.detail}</p>
            </li>
          ))}
          {views.map((view) => (
            <li key={view.id} className="border-b border-border py-3">
              <Link href={`/?view=${view.id}`} className="text-sm hover:underline">
                {view.name}
              </Link>
              <p className="text-xs text-muted-foreground">Saved filter</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
