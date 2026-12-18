import { APPROVED_EVENT_TYPES, DOMAIN_POLICIES, SESSION_TTL_SECONDS, type DomainPolicy } from "@cline/config";
import { getPubSub, getRedis, workspaceSettings as workspaceSettingsKey } from "@cline/cache";
import { emailAllowed, normalizeDomain } from "@cline/helpers";
import { eq } from "drizzle-orm";
import { getDb } from "../client.js";
import { workspaceSettings } from "../schema/settings.js";

const CACHE_TTL_SECONDS = 60;

export type WorkspaceSettingsRecord = {
  name: string;
  logoMediaId: string | null;
  logoKey: string | null;
  timezone: string;
  fiscalYearStartMonth: number;
  allowedEmailDomains: string[];
  domainPolicy: DomainPolicy;
  approvedEvents: string[];
  announcementChannelEnabled: boolean;
  branchAutoLink: boolean;
  repoSyncEnabled: boolean;
  initiativeDefaults: { status: string; health: string };
  releaseDefaults: { status: string };
  sessionTtlSeconds: number | null;
  allowMemberApiKeys: boolean;
  githubAskEnabled: boolean;
  githubAskUserId: string | null;
  updatedAt: string;
};

const FALLBACK: WorkspaceSettingsRecord = {
  name: "Cline",
  logoMediaId: null,
  logoKey: null,
  timezone: "UTC",
  fiscalYearStartMonth: 1,
  allowedEmailDomains: [],
  domainPolicy: "restrict_invites",
  approvedEvents: [],
  announcementChannelEnabled: true,
  branchAutoLink: true,
  repoSyncEnabled: true,
  initiativeDefaults: { status: "proposed", health: "none" },
  releaseDefaults: { status: "unreleased" },
  sessionTtlSeconds: null,
  allowMemberApiKeys: true,
  githubAskEnabled: false,
  githubAskUserId: null,
  updatedAt: new Date(0).toISOString(),
};

function timeZones(): Set<string> {
  return new Set(Intl.supportedValuesOf("timeZone"));
}

export function assertTimeZone(value: string): string {
  const zone = value.trim();
  if (!timeZones().has(zone)) throw new Error("Choose a valid IANA time zone.");
  return zone;
}

function toRecord(row: typeof workspaceSettings.$inferSelect): WorkspaceSettingsRecord {
  const policy = DOMAIN_POLICIES.includes(row.domainPolicy as DomainPolicy) ? (row.domainPolicy as DomainPolicy) : "restrict_invites";
  return {
    name: row.name,
    logoMediaId: row.logoMediaId,
    logoKey: row.logoKey,
    timezone: row.timezone,
    fiscalYearStartMonth: row.fiscalYearStartMonth,
    allowedEmailDomains: row.allowedEmailDomains ?? [],
    domainPolicy: policy,
    approvedEvents: row.approvedEvents ?? [],
    announcementChannelEnabled: row.announcementChannelEnabled,
    branchAutoLink: row.branchAutoLink,
    repoSyncEnabled: row.repoSyncEnabled,
    initiativeDefaults: row.initiativeDefaults ?? { status: "proposed", health: "none" },
    releaseDefaults: row.releaseDefaults ?? { status: "unreleased" },
    sessionTtlSeconds: row.sessionTtlSeconds,
    allowMemberApiKeys: row.allowMemberApiKeys,
    githubAskEnabled: row.githubAskEnabled,
    githubAskUserId: row.githubAskUserId,
    updatedAt: row.updatedAt.toISOString(),
  };
}

async function readRow(): Promise<WorkspaceSettingsRecord> {
  const rows = await getDb().select().from(workspaceSettings).where(eq(workspaceSettings.id, 1)).limit(1);
  const row = rows[0];
  if (row) return toRecord(row);
  const [created] = await getDb().insert(workspaceSettings).values({ id: 1, name: "Cline" }).onConflictDoNothing().returning();
  if (created) return toRecord(created);
  const again = await getDb().select().from(workspaceSettings).where(eq(workspaceSettings.id, 1)).limit(1);
  return again[0] ? toRecord(again[0]) : FALLBACK;
}

export async function getWorkspaceSettings(): Promise<WorkspaceSettingsRecord> {
  try {
    const redis = await getRedis();
    if (redis.available) {
      const cached = await redis.get(workspaceSettingsKey());
      if (cached) {
        try {
          const parsed = JSON.parse(cached) as WorkspaceSettingsRecord;
          return {
            ...FALLBACK,
            ...parsed,
            initiativeDefaults: parsed.initiativeDefaults ?? FALLBACK.initiativeDefaults,
            releaseDefaults: parsed.releaseDefaults ?? FALLBACK.releaseDefaults,
          };
        } catch {
          // Fall through to Postgres.
        }
      }
    }
    const record = await readRow();
    if (redis.available) await redis.set(workspaceSettingsKey(), JSON.stringify(record), CACHE_TTL_SECONDS);
    return record;
  } catch {
    try {
      return await readRow();
    } catch {
      return FALLBACK;
    }
  }
}

async function invalidateSettings(): Promise<void> {
  const redis = await getRedis();
  await redis.del(workspaceSettingsKey());
  const pubsub = await getPubSub();
  await pubsub.publish(workspaceSettingsKey(), "invalidate");
}

export type WorkspaceSettingsPatch = {
  name?: string;
  logoMediaId?: string | null;
  logoKey?: string | null;
  timezone?: string;
  fiscalYearStartMonth?: number;
  allowedEmailDomains?: string[];
  domainPolicy?: DomainPolicy;
  approvedEvents?: string[];
  announcementChannelEnabled?: boolean;
  branchAutoLink?: boolean;
  repoSyncEnabled?: boolean;
  initiativeDefaults?: { status: string; health: string };
  releaseDefaults?: { status: string };
  updatedBy?: string | null;
};

export async function updateWorkspaceSettings(patch: WorkspaceSettingsPatch): Promise<WorkspaceSettingsRecord> {
  const current = await readRow();
  const name = patch.name !== undefined ? patch.name.trim() : current.name;
  if (!name) throw new Error("Workspace name is required.");
  const timezone = patch.timezone !== undefined ? assertTimeZone(patch.timezone) : current.timezone;
  const month = patch.fiscalYearStartMonth ?? current.fiscalYearStartMonth;
  if (!Number.isInteger(month) || month < 1 || month > 12) throw new Error("Fiscal year starts in a month from January to December.");
  const domainPolicy = patch.domainPolicy ?? current.domainPolicy;
  if (!DOMAIN_POLICIES.includes(domainPolicy)) throw new Error("Unknown domain policy.");
  const allowedEmailDomains =
    patch.allowedEmailDomains !== undefined
      ? [...new Set(patch.allowedEmailDomains.map(normalizeDomain).filter((domain) => domain.includes(".")))]
      : current.allowedEmailDomains;
  let approvedEvents = current.approvedEvents;
  if (patch.approvedEvents !== undefined) {
    const unknown = patch.approvedEvents.filter((event) => !(APPROVED_EVENT_TYPES as readonly string[]).includes(event));
    if (unknown.length > 0) throw new Error("One or more approved events are not recognized.");
    approvedEvents = [...new Set(patch.approvedEvents)];
  }
  const initiativeDefaults = patch.initiativeDefaults ?? current.initiativeDefaults;
  const releaseDefaults = patch.releaseDefaults ?? current.releaseDefaults;
  const [row] = await getDb()
    .insert(workspaceSettings)
    .values({
      id: 1,
      name,
      timezone,
      fiscalYearStartMonth: month,
      allowedEmailDomains,
      domainPolicy,
      approvedEvents,
      announcementChannelEnabled: patch.announcementChannelEnabled ?? current.announcementChannelEnabled,
      branchAutoLink: patch.branchAutoLink ?? current.branchAutoLink,
      repoSyncEnabled: patch.repoSyncEnabled ?? current.repoSyncEnabled,
      initiativeDefaults,
      releaseDefaults,
      logoMediaId: patch.logoMediaId !== undefined ? patch.logoMediaId : current.logoMediaId,
      logoKey: patch.logoKey !== undefined ? patch.logoKey : current.logoKey,
      updatedBy: patch.updatedBy ?? null,
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: workspaceSettings.id,
      set: {
        name,
        timezone,
        fiscalYearStartMonth: month,
        allowedEmailDomains,
        domainPolicy,
        approvedEvents,
        announcementChannelEnabled: patch.announcementChannelEnabled ?? current.announcementChannelEnabled,
        branchAutoLink: patch.branchAutoLink ?? current.branchAutoLink,
        repoSyncEnabled: patch.repoSyncEnabled ?? current.repoSyncEnabled,
        initiativeDefaults,
        releaseDefaults,
        logoMediaId: patch.logoMediaId !== undefined ? patch.logoMediaId : current.logoMediaId,
        logoKey: patch.logoKey !== undefined ? patch.logoKey : current.logoKey,
        updatedBy: patch.updatedBy ?? null,
        updatedAt: new Date(),
      },
    })
    .returning();
  if (!row) throw new Error("Failed to save workspace settings");
  await invalidateSettings();
  return toRecord(row);
}

/** Turns GitHub /ask on for the admin who enabled it. Their agent provider answers, read-only. */
export async function setGithubAskEnabled(enabled: boolean, userId: string | null): Promise<WorkspaceSettingsRecord> {
  await readRow();
  const [row] = await getDb()
    .update(workspaceSettings)
    .set({
      githubAskEnabled: enabled,
      githubAskUserId: enabled ? userId : null,
      updatedBy: userId,
      updatedAt: new Date(),
    })
    .where(eq(workspaceSettings.id, 1))
    .returning();
  if (!row) throw new Error("Failed to save workspace settings");
  await invalidateSettings();
  return toRecord(row);
}

const MAX_SESSION_TTL = 60 * 60 * 24 * 400;

export async function effectiveSessionTtlSeconds(): Promise<number> {
  const settings = await getWorkspaceSettings();
  const value = settings.sessionTtlSeconds;
  if (value && value >= 300 && value <= MAX_SESSION_TTL) return value;
  return SESSION_TTL_SECONDS;
}

export async function updateSecurityPolicy(patch: {
  sessionTtlSeconds?: number | null;
  allowMemberApiKeys?: boolean;
  updatedBy?: string | null;
}): Promise<WorkspaceSettingsRecord> {
  const current = await readRow();
  let sessionTtlSeconds = current.sessionTtlSeconds;
  if (patch.sessionTtlSeconds !== undefined) {
    if (patch.sessionTtlSeconds === null) sessionTtlSeconds = null;
    else if (!Number.isInteger(patch.sessionTtlSeconds) || patch.sessionTtlSeconds < 300 || patch.sessionTtlSeconds > MAX_SESSION_TTL) {
      throw new Error("Session lifetime must be between 5 minutes and 400 days.");
    } else sessionTtlSeconds = patch.sessionTtlSeconds;
  }
  const allowMemberApiKeys = patch.allowMemberApiKeys ?? current.allowMemberApiKeys;
  const [row] = await getDb()
    .update(workspaceSettings)
    .set({
      sessionTtlSeconds,
      allowMemberApiKeys,
      updatedBy: patch.updatedBy ?? null,
      updatedAt: new Date(),
    })
    .where(eq(workspaceSettings.id, 1))
    .returning();
  if (!row) throw new Error("Failed to save security policy");
  await invalidateSettings();
  return toRecord(row);
}

export async function assertEmailDomainAllowed(email: string): Promise<void> {
  const settings = await getWorkspaceSettings();
  if (settings.domainPolicy !== "restrict_invites") return;
  if (emailAllowed(email, settings.allowedEmailDomains)) return;
  const domain = email.split("@")[1] || email;
  throw new Error(`${domain} is not on the workspace email-domain whitelist.`);
}
