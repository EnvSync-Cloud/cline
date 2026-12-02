"use client";

import { capturePageview, identifyAnalytics, initAnalytics } from "@/lib/analytics/client";
import { usePathname, useSearchParams } from "next/navigation";
import { Suspense, useEffect, type ReactNode } from "react";

function Pageviews() {
  const pathname = usePathname();
  const search = useSearchParams();
  useEffect(() => {
    if (!pathname) return;
    capturePageview(pathname);
  }, [pathname, search]);
  return null;
}

export function PostHogProvider({ user, children }: { user: { id: string; email: string; name: string | null }; children: ReactNode }) {
  if (typeof window !== "undefined") {
    initAnalytics();
    identifyAnalytics(user);
  }
  useEffect(() => {
    initAnalytics();
    identifyAnalytics(user);
  }, [user.id, user.email, user.name]);
  return (
    <>
      <Suspense fallback={null}>
        <Pageviews />
      </Suspense>
      {children}
    </>
  );
}
