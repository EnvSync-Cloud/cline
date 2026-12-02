import { cn } from "../cn";
import { Avatar, AvatarFallback } from "./avatar";

function AvatarStack({ people, max = 4, className }: { people: { id: string; label: string }[]; max?: number; className?: string }) {
  const shown = people.slice(0, max);
  const extra = people.length - shown.length;
  return (
    <div className={cn("flex items-center", className)}>
      {shown.map((person, index) => (
        <Avatar key={person.id} className={cn("h-5 w-5 ring-2 ring-background", index > 0 && "-ml-1.5")} title={person.label}>
          <AvatarFallback>{person.label.slice(0, 2).toUpperCase()}</AvatarFallback>
        </Avatar>
      ))}
      {extra > 0 ? <span className="ml-1 text-[11px] text-muted-foreground">+{extra}</span> : null}
    </div>
  );
}

export { AvatarStack };
