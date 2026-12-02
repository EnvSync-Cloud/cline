import { cva, type VariantProps } from "class-variance-authority";
import type { HTMLAttributes } from "react";
import { cn } from "../cn";

const badgeVariants = cva("inline-flex items-center rounded-full border px-1.5 py-0.5 text-[10px] font-medium leading-none", {
  variants: {
    variant: {
      default: "border-transparent bg-primary/15 text-primary",
      secondary: "border-transparent bg-secondary text-secondary-foreground",
      outline: "border-border text-muted-foreground",
      success: "border-transparent bg-emerald-500/15 text-emerald-300",
      warning: "border-transparent bg-amber-500/15 text-amber-200",
      danger: "border-transparent bg-red-500/15 text-red-300",
    },
  },
  defaultVariants: {
    variant: "secondary",
  },
});

function Badge({ className, variant, ...props }: HTMLAttributes<HTMLSpanElement> & VariantProps<typeof badgeVariants>) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />;
}

export { Badge, badgeVariants };
