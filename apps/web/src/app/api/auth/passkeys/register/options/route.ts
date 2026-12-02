import { getSession } from "@/lib/auth";
import { listPasskeyCredentials, saveAuthChallenge } from "@cline/db";
import { registrationOptions } from "@cline/integrations";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function POST() {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const exclude = await listPasskeyCredentials(session.user.id);
  const options = await registrationOptions({
    userId: session.user.id,
    email: session.user.email,
    name: session.user.name,
    exclude,
  });
  await saveAuthChallenge({ userId: session.user.id, challenge: options.challenge, purpose: "register" });
  return NextResponse.json(options);
}
