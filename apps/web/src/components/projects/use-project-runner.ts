"use client";

import { toast } from "@cline/ui";
import { useRouter } from "next/navigation";
import { useState } from "react";

export function useProjectRunner() {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  async function run(work: () => Promise<unknown>) {
    setPending(true);
    try {
      await work();
      router.refresh();
    } catch (error) {
      toast("Could not save", error instanceof Error ? error.message : undefined);
    } finally {
      setPending(false);
    }
  }
  return { run, pending, router };
}
