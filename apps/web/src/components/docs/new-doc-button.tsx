"use client";

import { Button } from "@cline/ui";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { createDocAction } from "@/lib/actions";

export function NewDocButton() {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  return (
    <Button
      size="sm"
      disabled={pending}
      onClick={() => {
        setPending(true);
        void createDocAction("Untitled")
          .then((doc) => router.push(`/docs/${doc.id}`))
          .finally(() => setPending(false));
      }}
    >
      New doc
    </Button>
  );
}
