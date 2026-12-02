import { redirect } from "next/navigation";

export default function InvitesRedirectPage() {
  redirect("/settings/administration/members");
}
