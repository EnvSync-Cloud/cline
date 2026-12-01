import type { ReactNode } from "react";

// TODO: slide-over issue detail `Sheet`/drawer stub.
// - Build on shadcn/ui `Sheet`.
// - Used for the Linear-style issue detail drawer.
// Left for local Grok CLI TeachX. Do not implement focus trap, animation, or sheet behavior here.

type DrawerProps = {
  children?: ReactNode;
  open?: boolean;
};

export function Drawer({ children }: DrawerProps) {
  return <aside data-stub="issue-drawer">{children}</aside>;
}
