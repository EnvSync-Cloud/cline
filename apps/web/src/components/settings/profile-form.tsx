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

  const initials = (name || profile.email).slice(0, 2).toUpperCase();

  return (
    <SettingsPage title="Profile" description="Manage how you appear to others in the workspace.">
      <SettingsSection>
        <SettingsRow label="Profile picture" description={avatar ? undefined : "PNG, JPEG, WebP or GIF"}>
          {avatar ? (
            <button type="button" className={cn(settingsButtonClass, "border-transparent bg-transparent text-[12px] text-muted-foreground hover:text-foreground")} disabled={pending} onClick={() => void save({ avatarMediaId: null }, "Avatar removed")}>
              Remove
            </button>
          ) : null}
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
          <button type="button" title="Upload a new picture" aria-label="Upload profile picture" disabled={pending} onClick={() => fileRef.current?.click()} className="group relative rounded-full outline-none focus-visible:ring-2 focus-visible:ring-[#5e6ad2] disabled:opacity-60">
            <Avatar className="h-10 w-10">
              {avatar ? <AvatarImage src={avatar} alt="" /> : null}
              <AvatarFallback className="text-[13px]">{initials}</AvatarFallback>
            </Avatar>
            <span className="absolute inset-0 flex items-center justify-center rounded-full bg-black/55 opacity-0 transition-opacity group-hover:opacity-100">
              <Upload className="h-3.5 w-3.5 text-white" />
            </span>
          </button>
        </SettingsRow>
        <SettingsRow label="Email">
          <span className="text-[13px] text-[#a0a1a7]">{profile.email}</span>
        </SettingsRow>
        <SettingsRow label="Full name">
          <input
            value={name}
            disabled={pending}
            aria-label="Full name"
            placeholder="Your name"
            className={cn(settingsInputClass, "w-[240px]")}
            onChange={(event) => setName(event.target.value)}
            onKeyDown={(event) => event.key === "Enter" && (event.target as HTMLInputElement).blur()}
            onBlur={() => {
              if ((profile.name ?? "") !== name.trim()) void save({ name: name.trim() || null });
            }}
          />
        </SettingsRow>
        <SettingsRow label="Time zone" description="Overrides the workspace time zone for you">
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
