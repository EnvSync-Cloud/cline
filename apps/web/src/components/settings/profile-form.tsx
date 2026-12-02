"use client";

import { updateProfileAction } from "@/lib/actions";
import { uploadWorkspaceImage } from "@/lib/upload-image";
import type { ProfileRecord } from "@cline/db";
import { Avatar, AvatarFallback, AvatarImage, toast } from "@cline/ui";
import { Upload } from "lucide-react";
import { useMemo, useRef, useState, type ReactNode } from "react";

const controlClass =
  "h-8 w-[240px] rounded-md border border-[#2a2b32] bg-[#18191d] px-2.5 text-[13px] text-[#e6e7ec] outline-none transition-colors placeholder:text-[#7d7e88] hover:border-[#34353c] focus:border-[#5e6ad2] focus:ring-1 focus:ring-[#5e6ad2]/40 disabled:opacity-50";

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : "Could not save.";
}

function ProfileRow({
  name,
  label,
  description,
  children,
}: {
  name: string;
  label: string;
  description?: string;
  children: ReactNode;
}) {
  return (
    <div className="flex min-h-[68px] items-center justify-between gap-6 px-5 py-4" data-profile-row={name}>
      <div className="min-w-0">
        <div className="text-[13px] font-medium text-[#e6e7ec]">{label}</div>
        {description ? <p className="mt-0.5 text-[12px] leading-snug text-[#7d7e88]">{description}</p> : null}
      </div>
      <div className="flex shrink-0 items-center justify-end gap-2" data-profile-control={name}>
        {children}
      </div>
    </div>
  );
}

function ProfileTimeZoneField({
  value,
  disabled,
  onChange,
}: {
  value: string;
  disabled?: boolean;
  onChange: (value: string) => void;
}) {
  const zones = useMemo(() => Intl.supportedValuesOf("timeZone"), []);
  const [query, setQuery] = useState("");
  const matches = zones.filter((zone) => zone.toLowerCase().includes(query.trim().toLowerCase())).slice(0, 8);

  return (
    <div className="relative w-[240px]">
      <input
        value={query || value}
        disabled={disabled}
        placeholder="Workspace default"
        aria-label="Time zone"
        className={controlClass}
        onChange={(event) => setQuery(event.target.value)}
        onBlur={() => {
          if (!query.trim()) {
            if (!value) onChange("");
          }
          setQuery("");
        }}
      />
      {query ? (
        <ul className="absolute z-20 mt-1 max-h-48 w-full overflow-y-auto rounded-md border border-[#2a2b32] bg-[#18191d] p-1 text-[13px] text-[#e6e7ec] shadow-lg">
          <li>
            <button
              type="button"
              className="block w-full rounded px-2 py-1 text-left text-[#c8c9d1] hover:bg-[#22232a]"
              onMouseDown={() => {
                onChange("");
                setQuery("");
              }}
            >
              Workspace default
            </button>
          </li>
          {matches.map((zone) => (
            <li key={zone}>
              <button
                type="button"
                className="block w-full rounded px-2 py-1 text-left hover:bg-[#22232a]"
                onMouseDown={() => {
                  onChange(zone);
                  setQuery("");
                }}
              >
                {zone}
              </button>
            </li>
          ))}
          {matches.length === 0 ? <li className="px-2 py-1 text-[#7d7e88]">No matches</li> : null}
        </ul>
      ) : null}
    </div>
  );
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
    <div className="px-8 py-10">
      <div className="mx-auto w-full max-w-[680px]">
        <h1 className="text-[22px] font-semibold tracking-tight text-[#e6e7ec]">Profile</h1>
        <div data-profile-card className="mt-8 divide-y divide-[#1f2127] overflow-hidden rounded-xl border border-[#23242a] bg-[#141518]">
        <ProfileRow name="picture" label="Profile picture" description={avatar ? undefined : "PNG, JPEG, WebP or GIF"}>
          {avatar ? (
            <button
              type="button"
              className="text-[12px] text-[#7d7e88] transition-colors hover:text-[#e6e7ec] disabled:opacity-50"
              disabled={pending}
              onClick={() => void save({ avatarMediaId: null }, "Avatar removed")}
            >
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
          <button
            type="button"
            title="Upload a new picture"
            aria-label="Upload profile picture"
            disabled={pending}
            onClick={() => fileRef.current?.click()}
            className="group relative h-9 w-9 shrink-0 rounded-full outline-none focus-visible:ring-2 focus-visible:ring-[#5e6ad2] disabled:opacity-60"
          >
            <Avatar className="h-9 w-9">
              {avatar ? <AvatarImage src={avatar} alt="" /> : null}
              <AvatarFallback className="text-[13px]">{initials}</AvatarFallback>
            </Avatar>
            <span className="absolute inset-0 flex items-center justify-center rounded-full bg-black/55 opacity-0 transition-opacity group-hover:opacity-100">
              <Upload className="h-3.5 w-3.5 text-white" />
            </span>
          </button>
        </ProfileRow>
        <ProfileRow name="email" label="Email">
          <span className="text-[13px] text-[#c8c9d1]">{profile.email}</span>
        </ProfileRow>
        <ProfileRow name="name" label="Full name">
          <input
            value={name}
            disabled={pending}
            aria-label="Full name"
            placeholder="Your name"
            className={controlClass}
            onChange={(event) => setName(event.target.value)}
            onKeyDown={(event) => event.key === "Enter" && (event.target as HTMLInputElement).blur()}
            onBlur={() => {
              if ((profile.name ?? "") !== name.trim()) void save({ name: name.trim() || null });
            }}
          />
        </ProfileRow>
        <ProfileRow name="timezone" label="Time zone" description="Overrides the workspace time zone for you">
          <ProfileTimeZoneField
            value={timezone}
            disabled={pending}
            onChange={(value) => {
              setTimezone(value);
              void save({ timezone: value || null });
            }}
          />
        </ProfileRow>
        </div>
      </div>
    </div>
  );
}
