import { EmptyState } from "@cline/ui";

export function PhaseStub({ title, phase }: { title: string; phase: number }) {
  return (
    <div className="flex min-h-[50vh] flex-1 items-center justify-center">
      <EmptyState title={title} description={`Arrives in Phase ${phase}`} />
    </div>
  );
}
