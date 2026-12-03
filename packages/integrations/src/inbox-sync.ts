import { getEnv } from "@cline/config";
import { getProject, getProjectWebhook, getWorkspaceSettings, logDeliveryFailure, registerProjectEventHook, webhooksFor } from "@cline/db";
import { decryptSecret } from "@cline/helpers";
import { sendProjectEvent } from "./discord.js";
import { recordAudit } from "./fanout.js";
import { installGithubSync } from "./github-sync.js";
import { installNotificationDelivery } from "./notify.js";

let installed = false;

export function installInboxSync(): void {
  if (installed) return;
  installed = true;
  installNotificationDelivery();
  installGithubSync();
  registerProjectEventHook(async (event) => {
    const settings = await getWorkspaceSettings();
    if (settings.approvedEvents.length > 0 && !settings.approvedEvents.includes(event.type)) return;
    const project = await getProject(event.projectId);
    const hooks = await webhooksFor(event.projectId, event.type);
    for (const hook of hooks) {
      const row = await getProjectWebhook(hook.id);
      if (!row?.urlEnc) continue;
      try {
        await sendProjectEvent(decryptSecret(row.urlEnc), {
          project: project?.name ?? "Project",
          kind: event.type,
          to: project?.statusName ?? project?.status ?? null,
          health: project?.health ?? null,
          body: event.type === "project.update_created" ? "A project update was posted." : `Status is ${project?.statusName ?? project?.status ?? "updated"}`,
          url: `${getEnv().APP_ORIGIN}/projects/${event.projectId}`,
        });
      } catch (error) {
        const message = error instanceof Error ? error.message : "Discord webhook failed";
        await logDeliveryFailure("discord", message);
        await recordAudit({ actorId: event.actorId, action: "discord.project_webhook_failed", entityType: "project", entityId: event.projectId, metadata: { error: message } });
      }
    }
  });
}
