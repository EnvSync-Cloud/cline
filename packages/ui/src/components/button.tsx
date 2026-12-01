import type { ButtonHTMLAttributes, ReactNode } from "react";

// TODO: shadcn/ui button primitive stub.
// Adopt shadcn/ui once TeachX wires the registry; keep variants aligned with `@cline/ui` tokens.
// Left for local Grok CLI TeachX. Do not implement the real button variants here.

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  children?: ReactNode;
};

export function Button({ children, ...props }: ButtonProps) {
  return (
    <button type="button" {...props}>
      {children}
    </button>
  );
}
