// TODO: Linear-style Kanban board shell.
// - Fixed states: Backlog, Todo, In Progress, Done.
// - Cycles, labels, fractional card ordering (Kanbi-style) persisted in Postgres.
// - Keyboard-first UX: global shortcuts (c, j/k, s, 1–4, Cmd+K), command palette,
//   optimistic updates, and a slide-over issue detail drawer (shadcn Sheet).
// - Visual shell from Circle; columns via @diceui/kanban.
// Left for local Grok CLI TeachX. Do not implement the board, DnD, or shortcuts here.

const STATES = ["Backlog", "Todo", "In Progress", "Done"] as const;

export function KanbanBoard() {
  return (
    <section className="grid flex-1 grid-cols-4 gap-3 p-6">
      {STATES.map((state) => (
        <div
          key={state}
          className="min-h-[24rem] rounded-md border border-neutral-800 bg-neutral-900/60 p-3"
        >
          <h2 className="mb-3 text-xs font-medium uppercase tracking-wider text-neutral-500">
            {state}
          </h2>
          <p className="text-xs text-neutral-600">Board stub — not implemented.</p>
        </div>
      ))}
    </section>
  );
}
