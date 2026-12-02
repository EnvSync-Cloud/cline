"use server";

import { audit, requireAdmin } from "@/lib/action-context";
import { saveOtelQueryConfig } from "@cline/integrations";
import { redirect } from "next/navigation";

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : "Could not save the trace backend";
}

export async function saveOtelAction(formData: FormData) {
  await requireAdmin();
  const disconnect = formData.get("intent") === "disconnect";
  const baseUrl = disconnect ? "" : String(formData.get("baseUrl") ?? "");
  const authHeader = disconnect ? "" : String(formData.get("authHeader") ?? "");
  const clearAuth = disconnect || formData.get("clearAuth") === "on";
  let error = "";
  try {
    const status = await saveOtelQueryConfig({ baseUrl, authHeader, clearAuth });
    await audit(status.configured ? "otel.configured" : "otel.cleared", "integration", "opentelemetry", {
      configured: status.configured,
      hasAuth: status.hasAuth,
    });
  } catch (caught) {
    error = messageOf(caught);
  }
  if (error) redirect(`/settings/integrations/opentelemetry?error=${encodeURIComponent(error.slice(0, 180))}`);
  redirect("/settings/integrations/opentelemetry?saved=1");
}
