"use client";

import { updateTeamAction } from "@/lib/actions";
import { ESTIMATE_CHOICES, ESTIMATE_SCALES, type EstimateScale } from "@cline/config";
import type { TeamRecord } from "@cline/db";
import { toast } from "@cline/ui";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { estimateSummary } from "@/lib/estimate-labels";
import { SettingsRow, SettingsSection, SettingsSelect, SettingsSwitch } from "./settings-card";
import { TeamSubpage, TreeRows, type TeamLite } from "./team-settings-ui";

export function TeamEstimates({ team, lite, isAdmin }: { team: TeamRecord; lite: TeamLite; isAdmin: boolean }) {
  const router = useRouter();
  const [scale, setScale] = useState<EstimateScale>(team.estimateScale);
  const [pending, setPending] = useState(false);
  const hasParent = Boolean(team.parentTeamId);

  async function run(task: () => Promise<unknown>, ok: string) {
    setPending(true);
    try {
      await task();
      toast(ok);
      router.refresh();
    } catch (error) {
      toast("Could not save", error instanceof Error ? error.message : "Could not save.");
    } finally {
      setPending(false);
    }
  }

  return (
    <TeamSubpage team={lite} title="Estimates" description="Estimate issue complexity and plan your team's capacity.">
      <SettingsSection>
        <SettingsRow label="Issue estimation" description="The scale used when estimating issues in this team">
          <SettingsSelect
            value={scale}
            disabled={!isAdmin || pending || team.inherit.estimates}
            aria-label="Issue estimation"
            className="min-w-[260px]"
            onChange={(event) => {
              const next = event.target.value as EstimateScale;
              setScale(next);
              void run(() => updateTeamAction({ id: team.id, estimateScale: next }), "Estimates updated");
            }}
          >
            {ESTIMATE_SCALES.map((item) => (
              <option key={item} value={item}>
                {estimateSummary(item)}
              </option>
            ))}
          </SettingsSelect>
        </SettingsRow>
        <TreeRows>
          <SettingsRow label="Scale values" description={scale === "none" ? "Issues in this team cannot be estimated." : "Estimates an issue can take, in order."}>
            <span className="flex flex-wrap justify-end gap-1">
              {ESTIMATE_CHOICES[scale].map((choice) => (
                <span key={choice.value} className="rounded border border-white/[0.09] bg-white/[0.04] px-1.5 py-0.5 text-[12px] text-foreground">
                  {choice.label}
                </span>
              ))}
              {scale === "none" ? <span className="text-[12px] text-muted-foreground">—</span> : null}
            </span>
          </SettingsRow>
          {hasParent ? (
            <SettingsRow label="Use parent team's estimates" description="Follow the parent team's scale instead of setting one here">
              <SettingsSwitch
                checked={team.inherit.estimates}
                label="Use parent team's estimates"
                disabled={!isAdmin || pending}
                onCheckedChange={(checked) => void run(() => updateTeamAction({ id: team.id, inherit: { estimates: checked } }), "Inheritance updated")}
              />
            </SettingsRow>
          ) : null}
        </TreeRows>
      </SettingsSection>
    </TeamSubpage>
  );
}
