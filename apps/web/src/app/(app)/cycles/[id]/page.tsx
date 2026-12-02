import { getSession } from "@/lib/auth";
import { cycleBurnup, getBoardData, getCycle, runCycleJob } from "@cline/db";
import { BurnupChart } from "@cline/ui";
import Link from "next/link";
import { notFound } from "next/navigation";

export const dynamic = "force-dynamic";

export default async function CyclePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await getSession();
  if (!session) notFound();
  await runCycleJob().catch(() => undefined);
  const cycle = await getCycle(id);
  if (!cycle) notFound();
  const [points, board] = await Promise.all([cycleBurnup(id), getBoardData({ cycleId: id, actorId: session.user.id })]);
  return (
    <section className="min-h-screen">
      <header className="flex h-12 items-center border-b border-border px-4">
        <h1 className="text-sm font-medium">{cycle.name}</h1>
      </header>
      <div className="mx-auto flex max-w-3xl flex-col gap-6 px-6 py-6">
        <p className="text-xs text-muted-foreground">
          {cycle.status}
          {cycle.startsAt ? ` · ${cycle.startsAt.slice(0, 10)}` : ""}
          {cycle.endsAt ? ` – ${cycle.endsAt.slice(0, 10)}` : ""}
        </p>
        <BurnupChart points={points.map((point) => ({ day: point.day, scope: point.scope, completed: point.completed }))} />
        <ul>
          {board.issues.map((issue) => (
            <li key={issue.id} className="border-b border-border py-2 text-sm">
              <Link href={`/issues/${issue.id}`} className="hover:underline">
                {issue.title}
              </Link>
              <span className="ml-2 text-xs text-muted-foreground">{issue.state}</span>
            </li>
          ))}
          {board.issues.length === 0 ? <li className="text-xs text-muted-foreground">No issues are in this cycle.</li> : null}
        </ul>
      </div>
    </section>
  );
}
