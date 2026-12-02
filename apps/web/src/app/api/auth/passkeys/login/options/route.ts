import { findUserByEmail, listPasskeyCredentials, saveAuthChallenge } from "@cline/db";
import { authenticationOptions } from "@cline/integrations";
import { NextResponse } from "next/server";
import { z } from "zod";

export const dynamic = "force-dynamic";

const GENERIC = "Sign in with a passkey is not available for that account.";

export async function POST(request: Request) {
  const body = z.object({ email: z.string().email().optional() }).safeParse(await request.json().catch(() => ({})));
  if (!body.success) return NextResponse.json({ error: GENERIC }, { status: 400 });
  const email = body.data.email?.trim().toLowerCase();
  if (!email) {
    const options = await authenticationOptions([]);
    await saveAuthChallenge({ userId: null, challenge: options.challenge, purpose: "login" });
    return NextResponse.json(options);
  }
  const user = await findUserByEmail(email);
  if (user && user.status !== "active") return NextResponse.json({ error: "This account cannot sign in." }, { status: 403 });
  const credentials = user ? await listPasskeyCredentials(user.id) : [];
  if (!user || credentials.length === 0) return NextResponse.json({ error: GENERIC }, { status: 400 });
  const options = await authenticationOptions(credentials);
  await saveAuthChallenge({ userId: user.id, challenge: options.challenge, purpose: "login" });
  return NextResponse.json(options);
}
