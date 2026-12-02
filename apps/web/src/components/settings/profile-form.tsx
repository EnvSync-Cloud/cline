"use client";

import { TimeZoneField } from "@/components/settings/time-zone-field";
import { updateProfileAction } from "@/lib/actions";
import { uploadWorkspaceImage } from "@/lib/upload-image";
import type { ProfileRecord } from "@cline/db";
import { Avatar, AvatarFallback, AvatarImage, cn, toast } from "@cline/ui";
import { Upload } from "lucide-react";
import { useRef, useState } from "react";
import { SettingsPage, SettingsRow, SettingsSection, settingsButtonClass, settingsInputClass } from "./settings-card";

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : "Could not save.";
}

export function ProfileForm({ profile }: { profile: ProfileRecord }) {
  const [name, setName] = useState(profile.name ?? "");
  const [avatar, setAvatar] = useState(profile.avatarUrl);
  const [timezone, setTimezone] = useState(profile.timezone ?? "");
  const [pending, setPending] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  async function save(patch: { name?: string | null; timezone?: string | null; avatarMediaId?: string | null }, ok = "Profile updated") {
    setPending(true);
    try {
      const saved = await updateProfileAction(patch);
      setAvatar(saved.avatarUrl);
      toast(ok);
    } catch (error) {
      toast("Could not save", messageOf(error));
    } finally {
      setPending(false);
    }
  }

  function pick(file: File) {
    setPending(true);
    void (async () => {
      try {
        const mediaId = await uploadWorkspaceImage(file, "avatar");
        await save({ avatarMediaId: mediaId }, "Avatar updated");
      } catch (error) {
        toast("Could not update the avatar", messageOf(error));
        setPending(false);
      }
    })();
  }

  return (
    <SettingsPage title="Profile" description="Manage how you appear to others in the workspace.">
      <SettingsSection>
        <SettingsRow label="Profile picture" description="PNG, JPEG, WebP or GIF">
          <Avatar className="h-9 w-9">
            {avatar ? <AvatarImage src={avatar} alt="" /> : null}
            <AvatarFallback className="text-[12px]">{(name || profile.email).slice(0, 2).toUpperCase()}</AvatarFallback>
          </Avatar>
          <input
            ref={fileRef}
            type="file"
            hidden
            accept="image/png,image/jpeg,image/webp,image/gif"
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (file) pick(file);
            }}
          />
          <button type="button" className={settingsButtonClass} disabled={pending} onClick={() => fileRef.current?.click()}>
            <Upload /> {avatar ? "Change" : "Upload"}
          </button>
          {avatar ? (
            <button type="button" className={cn(settingsButtonClass, "border-transparent bg-transparent text-muted-foreground hover:text-foreground")} disabled={pending} onClick={() => void save({ avatarMediaId: null }, "Avatar removed")}>
              Remove
            </button>
          ) : null}
        </SettingsRow>
        <SettingsRow label="Email" description="Comes from your sign-in provider">
          <span className="text-[13px] text-[#a0a1a7]">{profile.email}</span>
        </SettingsRow>
        <SettingsRow label="Full name" description="Shown on issues, comments and mentions">
          <input
            value={name}
            disabled={pending}
            aria-label="Display name"
            className={cn(settingsInputClass, "w-[240px]")}
            onChange={(event) => setName(event.target.value)}
            onKeyDown={(event) => event.key === "Enter" && (event.target as HTMLInputElement).blur()}
            onBlur={() => {
              if ((profile.name ?? "") !== name.trim()) void save({ name: name.trim() || null });
            }}
          />
        </SettingsRow>
      </SettingsSection>
      <SettingsSection title="Time zone">
        <SettingsRow label="Personal time zone" description="Overrides the workspace time zone for you">
          <TimeZoneField
            value={timezone}
            allowEmpty
            disabled={pending}
            onChange={(value) => {
              setTimezone(value);
              void save({ timezone: value || null });
            }}
          />
        </SettingsRow>
      </SettingsSection>
    </SettingsPage>
  );
}
