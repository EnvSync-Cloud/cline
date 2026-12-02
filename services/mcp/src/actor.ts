import { AsyncLocalStorage } from "node:async_hooks";
import type { IncomingMessage } from "node:http";
import { getEnv } from "@cline/config";
import { findActiveAdmin, findUserByEmail, findUserById } from "@cline/db";

export type McpActor = {
  id: string;
  email: string;
  role: "admin" | "member";
  status: string;
  /** Null means unrestricted (session, workspace key, stdio). A personal API key or OAuth token carries its scopes. */
  scopes: string[] | null;
  apiKeyId?: string;
  appId?: string | null;
  authorizationId?: string | null;
  actorType?: "user" | "app";
  isAgent?: boolean;
};

const storage = new AsyncLocalStorage<McpActor>();
let fallback: McpActor | null = null;

export function bindActor(actor: McpActor) {
  fallback = actor;
}

export function runWithActor<T>(actor: McpActor, fn: () => T): T {
  return storage.run(actor, fn);
}

export function currentActor(): McpActor {
  const actor = storage.getStore() ?? fallback;
  if (!actor || actor.status !== "active") throw new Error("No signed-in user for this MCP call.");
  return actor;
}

export function requireUser(): McpActor {
  return currentActor();
}

export function requireAdmin(): McpActor {
  const actor = currentActor();
  if (actor.isAgent) throw new Error("Agents cannot perform admin actions.");
  if (actor.role !== "admin") throw new Error("Only an admin can do that.");
  return actor;
}

function headerValue(request: IncomingMessage | undefined, name: string): string {
  if (!request) return "";
  const value = request.headers[name];
  return typeof value === "string" ? value.trim() : "";
}

export async function resolveActor(request?: IncomingMessage): Promise<McpActor> {
  const headerId = headerValue(request, "x-cline-user-id");
  const headerEmail = headerValue(request, "x-cline-user-email");
  const envEmail = getEnv().MCP_ACTOR_EMAIL.trim();
  const user = headerId
    ? await findUserById(headerId)
    : headerEmail
      ? await findUserByEmail(headerEmail)
      : envEmail
        ? await findUserByEmail(envEmail)
        : await findActiveAdmin();
  if (!user || user.status !== "active") throw new Error("No active user is available for MCP.");
  if (user.role !== "admin" && user.role !== "member") throw new Error("No active user is available for MCP.");
  return { id: user.id, email: user.email, role: user.role, status: user.status, scopes: null };
}

export async function subjectUserId(requested?: string): Promise<string> {
  const actor = currentActor();
  if (!requested || requested === actor.id) return actor.id;
  if (actor.role !== "admin") throw new Error("Only an admin can change another user's settings.");
  const user = await findUserById(requested);
  if (!user || user.status === "removed") throw new Error("User not found.");
  return user.id;
}
