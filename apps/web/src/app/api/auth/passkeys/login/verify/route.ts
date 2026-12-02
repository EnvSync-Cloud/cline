import { captureServerEvent } from "@/lib/analytics/server";
import { cookieOptions, issueSession } from "@/lib/auth";
import { challengeFromClientData } from "@/lib/passkey";
import { SESSION_COOKIE } from "@cline/config";
import { consumeAuthChallenge, findUserById, getPasskeyByCredentialId, noteUsage, touchPasskey } from "@cline/db";
import { recordAudit, verifyAuthentication } from "@cline/integrations";
import { NextResponse } from "next/server";
import { z } from "zod";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const body = z.object({ response: z.unknown() }).safeParse(await request.json().catch(() => null));
  if (!body.success) return NextResponse.json({ error: "Passkey response was empty." }, { status: 400 });
  try {
    const challenge = challengeFromClientData(body.data.response);
    const stored = await consumeAuthChallenge(challenge, "login");
    if (!stored) return NextResponse.json({ error: "This passkey challenge expired. Start again." }, { status: 400 });
    const credentialId = credentialIdFrom(body.data.response);
    const passkey = await getPasskeyByCredentialId(credentialId);
    if (!passkey) return NextResponse.json({ error: "Sign in with a passkey is not available for that account." }, { status: 400 });
    if (stored.userId && stored.userId !== passkey.userId) return NextResponse.json({ error: "Sign in with a passkey is not available for that account." }, { status: 400 });
    const user = await findUserById(passkey.userId);
    if (!user || user.status !== "active" || (user.role !== "admin" && user.role !== "member")) {
      return NextResponse.json({ error: "This account cannot sign in." }, { status: 403 });
    }
    const verified = await verifyAuthentication(body.data.response, challenge, {
      id: passkey.credentialId,
      publicKey: Buffer.from(passkey.publicKey),
      counter: Number(passkey.counter),
      transports: passkey.transports ?? [],
    });
    await touchPasskey(passkey.id, verified.newCounter);
    const issued = await issueSession(user.id, request.headers);
    await recordAudit({ actorId: user.id, action: "auth.login", entityType: "user", entityId: user.id, metadata: { method: "passkey" } });
    captureServerEvent(user.id, "auth_login", { method: "passkey" });
    void noteUsage("logins", user.id).catch(() => undefined);
    const response = NextResponse.json({ ok: true });
    response.cookies.set(SESSION_COOKIE, issued.token, { ...cookieOptions, maxAge: issued.maxAge });
    return response;
  } catch (error) {
    const message = error instanceof Error ? error.message : "Passkey sign-in failed.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

function credentialIdFrom(response: unknown): string {
  if (!response || typeof response !== "object" || !("id" in response)) throw new Error("Passkey response was empty.");
  const id = (response as { id?: unknown }).id;
  if (typeof id !== "string" || !id) throw new Error("Passkey response was empty.");
  return id;
}
