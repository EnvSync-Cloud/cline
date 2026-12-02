"use client";

import { TimeZoneField } from "@/components/settings/time-zone-field";
import { updateProfileAction } from "@/lib/actions";
import { uploadWorkspaceImage } from "@/lib/upload-image";
import type { ProfileRecord } from "@cline/db";
import { Avatar, AvatarFallback, AvatarImage, Button, FormRow, Input, toast } from "@cline/ui";
import { useState } from "react";

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : "Could not save.";
}

export function ProfileForm({ profile }: { profile: ProfileRecord }) {
  const [name, setName] = useState(profile.name ?? "");
  const [avatar, setAvatar] = useState(profile.avatarUrl);
  const [timezone, setTimezone] = useState(profile.timezone ?? "");
  const [pending, setPending] = useState(false);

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

  return (
    <div className="mx-auto w-full max-w-2xl px-8 py-8">
      <h1 className="text-sm font-medium">Profile</h1>
      <p className="mt-1 text-xs text-muted-foreground">Your name, photo, and personal time zone.</p>
      <div className="mt-6 flex items-center gap-4">
        <Avatar className="h-16 w-16">
          {avatar ? <AvatarImage src={avatar} alt="" /> : null}
          <AvatarFallback>{(name || profile.email).slice(0, 2).toUpperCase()}</AvatarFallback>
        </Avatar>
        <div>
          <Input
            type="file"
            accept="image/png,image/jpeg,image/webp,image/gif"
            className="max-w-xs text-xs"
            disabled={pending}
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (!file) return;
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
            }}
          />
          {avatar ? (
            <Button type="button" variant="ghost" className="mt-2" disabled={pending} onClick={() => void save({ avatarMediaId: null }, "Avatar removed")}>
              Remove
            </Button>
          ) : null}
        </div>
      </div>
      <div className="mt-4">
        <FormRow label="Display name">
          <Input
            value={name}
            disabled={pending}
            className="w-56"
            onChange={(event) => setName(event.target.value)}
            onBlur={() => {
              if ((profile.name ?? "") !== name.trim()) void save({ name: name.trim() || null });
            }}
          />
        </FormRow>
        <FormRow label="Time zone" description="Overrides the workspace time zone for you.">
          <TimeZoneField
            value={timezone}
            allowEmpty
            disabled={pending}
            onChange={(value) => {
              setTimezone(value);
              void save({ timezone: value || null });
            }}
          />
        </FormRow>
        <FormRow label="Email" description="Comes from your sign-in provider.">
          <Input value={profile.email} readOnly className="w-56" />
        </FormRow>
      </div>
    </div>
  );
}