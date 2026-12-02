import { ProfileForm } from "@/components/settings/profile-form";
import { requireUser } from "@/lib/auth";
import { getProfile } from "@cline/db";

export const dynamic = "force-dynamic";

export default async function ProfilePage() {
  const session = await requireUser();
  const profile = await getProfile(session.user.id);
  return <ProfileForm profile={profile} />;
}