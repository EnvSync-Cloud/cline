import { forwardRef, type LabelHTMLAttributes } from "react";
import { cn } from "../cn";

const Label = forwardRef<HTMLLabelElement, LabelHTMLAttributes<HTMLLabelElement>>(function Label({ className, ...props }, ref) {
  return <label ref={ref} className={cn("text-xs font-medium text-foreground", className)} {...props} />;
});

export { Label };
