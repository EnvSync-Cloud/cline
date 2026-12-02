"use client";

import { updateWorkspaceAction } from "@/lib/actions";
import { HEALTH_VALUES, INITIATIVE_STATUSES, RELEASE_STATUSES } from "@cline/config/constants";
import { toast } from "@cline/ui";
import { Archive, CircleDashed, Rocket } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { SettingsRow, SettingsSection } from "./settings-card";
import { HealthDot, RowSelect, SettingsShell, StatusRing, humanize } from "./settings-kit";

const INITIATIVE_CATEGORY: Record<string, string> = { proposed: "backlog", planned: "planned", active: "started", completed: "completed", canceled: "canceled" };
const INITIATIVE_COLOR: Record<string, string> = { proposed: "#95a2b3", planned: "#e2e2e2", active: "#f2c94c", completed: "#5e6ad2", canceled: "#95a2b3" };

function useSave() {
  const router = useRouter();
  return async (patch: Parameters<typeof updateWorkspaceAction>[0]) => {
    try {
      await updateWorkspaceAction(patch);
      toast("Defaults saved");
      router.refresh();
      return true;
    } catch (error) {
      toast("Could not save", error instanceof Error ? error.message : "Could not save.");
      return false;
    }
  };
}

const readOnlyValue = (icon: React.ReactNode, text: string) => (
  <span className="inline-flex items-center gap-2 text-[13px] text-ink-muted">
    {icon}
    {text}
  </span>
);

export function InitiativeDefaultsForm({ defaults, readOnly }: { defaults: { status: string; health: string }; readOnly?: boolean }) {
  const save = useSave();
  const [status, setStatus] = useState(defaults.status);
  const [health, setHealth] = useState(defaults.health);
  const statusOptions = INITIATIVE_STATUSES.map((item) => ({ value: item, label: humanize(item), icon: <StatusRing category={INITIATIVE_CATEGORY[item] ?? "planned"} color={INITIATIVE_COLOR[item]} /> }));
  const healthOptions = HEALTH_VALUES.map((item) => ({ value: item, label: item === "none" ? "No health" : humanize(item), icon: <HealthDot value={item} /> }));
  return (
    <SettingsShell title="Initiatives" description="Initiatives group projects toward a larger goal. Nesting stops at five levels.">
      <SettingsSection title="Defaults" description="New initiatives start with these values.">
        <SettingsRow label="Default status" description="Status a new initiative is created with">
          {readOnly ? (
            readOnlyValue(<StatusRing category={INITIATIVE_CATEGORY[status] ?? "planned"} color={INITIATIVE_COLOR[status]} />, humanize(status))
          ) : (
            <RowSelect
              label="Default status"
              value={status}
              options={statusOptions}
              onChange={(next) => {
                const previous = status;
                setStatus(next);
                void save({ initiativeDefaults: { status: next, health } }).then((ok) => !ok && setStatus(previous));
              }}
            />
          )}
        </SettingsRow>
        <SettingsRow label="Default health" description="Health a new initiative reports until its first update">
          {readOnly ? (
            readOnlyValue(<HealthDot value={health} />, health === "none" ? "No health" : humanize(health))
          ) : (
            <RowSelect
              label="Default health"
              value={health}
              options={healthOptions}
              onChange={(next) => {
                const previous = health;
                setHealth(next);
                void save({ initiativeDefaults: { status, health: next } }).then((ok) => !ok && setHealth(previous));
              }}
            />
          )}
        </SettingsRow>
      </SettingsSection>
      {readOnly ? <p className="text-[12px] text-ink-faint">Only admins can change these defaults.</p> : null}
    </SettingsShell>
  );
}

export function ReleaseDefaultsForm({ defaults, readOnly }: { defaults: { status: string }; readOnly?: boolean }) {
  const save = useSave();
  const [status, setStatus] = useState(defaults.status);
  const icon = (item: string) => (item === "released" ? <Rocket className="h-3.5 w-3.5 text-[#4cb782]" /> : item === "archived" ? <Archive className="h-3.5 w-3.5 text-ink-muted" /> : <CircleDashed className="h-3.5 w-3.5 text-ink-muted" />);
  return (
    <SettingsShell title="Releases" description="Marking a release as released moves its issues forward when their workflow allows it.">
      <SettingsSection title="Defaults">
        <SettingsRow label="Default status" description="Status a new release is created with">
          {readOnly ? (
            readOnlyValue(icon(status), humanize(status))
          ) : (
            <RowSelect
              label="Default release status"
              value={status}
              options={RELEASE_STATUSES.map((item) => ({ value: item, label: humanize(item), icon: icon(item) }))}
              onChange={(next) => {
                const previous = status;
                setStatus(next);
                void save({ releaseDefaults: { status: next } }).then((ok) => !ok && setStatus(previous));
              }}
            />
          )}
        </SettingsRow>
      </SettingsSection>
      {readOnly ? <p className="text-[12px] text-ink-faint">Only admins can change these defaults.</p> : null}
    </SettingsShell>
  );
}
