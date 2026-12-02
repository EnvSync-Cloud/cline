import { challengeFromClientData } from "@/lib/passkey";
import { getSession } from "@/lib/auth";
import { consumeAuthChallenge, insertPasskey } from "@cline/db";
import { recordAudit, verifyRegistration } from "@cline/integrations";
import { NextResponse } from "next/server";
import { z } from "zod";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const body = z.object({ response: z.unknown(), deviceName: z.string().max(80).optional() }).safeParse(await request.json().catch(() => null));
  if (!body.success) return NextResponse.json({ error: "Passkey response was empty." }, { status: 400 });
  try {
    const challenge = challengeFromClientData(body.data.response);
    const stored = await consumeAuthChallenge(challenge, "register");
    if (!stored || stored.userId !== session.user.id) return NextResponse.json({ error: "This passkey challenge expired. Start again." }, { status: 400 });
    const credential = await verifyRegistration(body.data.response, challenge);
    const id = await insertPasskey({
      userId: session.user.id,
      credentialId: credential.credentialId,
      publicKey: credential.publicKey,
      counter: credential.counter,
      transports: credential.transports,
      deviceName: body.data.deviceName?.trim() || "Passkey",
      backedUp: credential.backedUp,
    });
    await recordAudit({ actorId: session.user.id, action: "passkey.added", entityType: "passkey", entityId: id, metadata: { deviceName: body.data.deviceName?.trim() || "Passkey" } });
    return NextResponse.json({ id });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Passkey registration failed.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
