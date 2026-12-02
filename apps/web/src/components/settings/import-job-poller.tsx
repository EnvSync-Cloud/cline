"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

export function ImportJobPoller({ id, status }: { id: string; status: string }) {
  const router = useRouter();
  useEffect(() => {
    if (status !== "running" && status !== "pending") return;
    const timer = setInterval(async () => {
      const response = await fetch(`/api/import/${id}`);
      if (!response.ok) return;
      const body = (await response.json()) as { status?: string };
      if (body.status === "ready" || body.status === "failed") router.refresh();
    }, 2000);
    return () => clearInterval(timer);
  }, [id, status, router]);
  return null;
}
