import { KanbanBoard } from "@/components/kanban/board";

export default function HomePage() {
  return (
    <main className="min-h-screen bg-neutral-950 text-neutral-100">
      <header className="border-b border-neutral-800 px-6 py-4">
        <h1 className="text-sm font-medium tracking-wide text-neutral-300">
          Cline
        </h1>
      </header>
      <KanbanBoard />
    </main>
  );
}
