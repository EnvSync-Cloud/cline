import Link from "next/link";

export const dynamic = "force-dynamic";

export default function ProjectUpdatesSettingsPage() {
  return (
    <section className="px-8 py-8">
      <h1 className="text-lg font-medium">Project updates</h1>
      <p className="mt-2 max-w-xl text-sm text-muted-foreground">
        Post an update from a project. The health you choose becomes the health shown on the projects table. Open a project to write the next update.
      </p>
      <Link href="/projects" className="mt-4 inline-flex text-sm underline">
        Projects
      </Link>
    </section>
  );
}
