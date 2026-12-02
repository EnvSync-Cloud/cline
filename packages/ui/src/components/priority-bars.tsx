const LEVEL: Record<string, number> = { urgent: 4, high: 3, medium: 2, low: 1, none: 0 };

export function PriorityBars({ priority }: { priority: string }) {
  const level = LEVEL[priority] ?? 0;
  return (
    <span className="inline-flex items-end gap-0.5" aria-label={priority === "none" ? "No priority" : priority}>
      {[1, 2, 3, 4].map((step) => (
        <span key={step} className={`w-1 rounded-sm ${step <= level ? "bg-foreground" : "bg-muted"}`} style={{ height: 4 + step * 3 }} />
      ))}
    </span>
  );
}
