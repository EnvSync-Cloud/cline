"use client";

import type { ReactNode } from "react";
import { cn } from "../cn";
import { Sheet, SheetClose, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "./sheet";

type DrawerProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title?: string;
  description?: string;
  children?: ReactNode;
  className?: string;
};

export function Drawer({ open, onOpenChange, title, description, children, className }: DrawerProps) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className={cn("max-w-xl", className)}>
        <SheetHeader>
          <div className="min-w-0">
            <SheetTitle>{title ?? "Issue"}</SheetTitle>
            {description ? <SheetDescription>{description}</SheetDescription> : <SheetDescription className="sr-only">Issue details</SheetDescription>}
          </div>
          <SheetClose className="rounded-md px-2 py-1 text-xs text-muted-foreground hover:bg-accent hover:text-foreground">Esc</SheetClose>
        </SheetHeader>
        <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>
      </SheetContent>
    </Sheet>
  );
}
