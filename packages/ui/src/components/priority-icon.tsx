import { cn } from "../cn";

function PriorityIcon({ priority, className }: { priority: string; className?: string }) {
  const tone =
    priority === "urgent" ? "text-orange-400" : priority === "high" ? "text-red-400" : priority === "medium" ? "text-amber-300" : priority === "low" ? "text-blue-300" : "text-muted-foreground";
  const bars = priority === "low" ? 1 : priority === "medium" ? 2 : priority === "high" || priority === "urgent" ? 3 : 0;
  return (
    <svg viewBox="0 0 16 16" className={cn("h-3.5 w-3.5", tone, className)} aria-label={`Priority ${priority}`}>
      {priority === "urgent" ? (
        <path fill="currentColor" d="M8 2.2 14.2 13H1.8L8 2.2Zm0 3.2-.7 3.3h1.4L8 5.4ZM8.7 11.2a.7.7 0 1 1-1.4 0 .7.7 0 0 1 1.4 0Z" />
      ) : bars === 0 ? (
        <path fill="currentColor" d="M3 7.25h10v1.5H3z" />
      ) : (
        <g fill="currentColor">
          <rect x="2" y="10" width="2.4" height="3" rx="0.4" opacity={bars >= 1 ? 1 : 0.25} />
          <rect x="6.8" y="7" width="2.4" height="6" rx="0.4" opacity={bars >= 2 ? 1 : 0.25} />
          <rect x="11.6" y="4" width="2.4" height="9" rx="0.4" opacity={bars >= 3 ? 1 : 0.25} />
        </g>
      )}
    </svg>
  );
}

export { PriorityIcon };
