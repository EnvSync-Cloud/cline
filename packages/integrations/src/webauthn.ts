import { getEnv } from "@cline/config";
import { generateAuthenticationOptions, generateRegistrationOptions, verifyAuthenticationResponse, verifyRegistrationResponse } from "@simplewebauthn/server";
import type { AuthenticationResponseJSON, RegistrationResponseJSON } from "@simplewebauthn/server";

function asRegistration(value: unknown): RegistrationResponseJSON {
  if (!value || typeof value !== "object") throw new Error("Passkey response was empty.");
  return value as RegistrationResponseJSON;
}

function asAuthentication(value: unknown): AuthenticationResponseJSON {
  if (!value || typeof value !== "object") throw new Error("Passkey response was empty.");
  return value as AuthenticationResponseJSON;
}

export function webauthnRelyingParty() {
  const env = getEnv();
  const origin = (env.APP_ORIGIN || env.NEXT_PUBLIC_APP_URL).replace(/\/$/, "");
  const rpID = new URL(origin).hostname;
  return { rpID, rpName: "Cline", origin };
}

export async function registrationOptions(input: { userId: string; email: string; name: string | null; exclude: { credentialId: string; transports: string[] }[] }) {
  const rp = webauthnRelyingParty();
  return generateRegistrationOptions({
    rpName: rp.rpName,
    rpID: rp.rpID,
    userName: input.email,
    userID: new TextEncoder().encode(input.userId),
    userDisplayName: input.name || input.email,
    attestationType: "none",
    excludeCredentials: input.exclude.map((row) => ({ id: row.credentialId, transports: row.transports })),
    authenticatorSelection: { residentKey: "preferred", userVerification: "preferred" },
  });
}

export async function verifyRegistration(response: unknown, expectedChallenge: string) {
  const rp = webauthnRelyingParty();
  const verified = await verifyRegistrationResponse({
    response: asRegistration(response),
    expectedChallenge,
    expectedOrigin: rp.origin,
    expectedRPID: rp.rpID,
    requireUserVerification: false,
  });
  if (!verified.verified) throw new Error("Passkey registration was not verified.");
  const credential = verified.registrationInfo.credential;
  return {
    credentialId: credential.id,
    publicKey: Buffer.from(credential.publicKey),
    counter: credential.counter,
    transports: credential.transports ?? [],
    backedUp: verified.registrationInfo.credentialBackedUp,
  };
}

export async function authenticationOptions(allow: { credentialId: string; transports: string[] }[]) {
  const rp = webauthnRelyingParty();
  return generateAuthenticationOptions({
    rpID: rp.rpID,
    allowCredentials: allow.map((row) => ({ id: row.credentialId, transports: row.transports })),
    userVerification: "preferred",
  });
}

export async function verifyAuthentication(response: unknown, expectedChallenge: string, credential: { id: string; publicKey: Buffer; counter: number; transports?: string[] }) {
  const rp = webauthnRelyingParty();
  const verified = await verifyAuthenticationResponse({
    response: asAuthentication(response),
    expectedChallenge,
    expectedOrigin: rp.origin,
    expectedRPID: rp.rpID,
    requireUserVerification: false,
    credential: {
      id: credential.id,
      publicKey: new Uint8Array(credential.publicKey),
      counter: credential.counter,
      transports: credential.transports,
    },
  });
  if (!verified.verified) throw new Error("Passkey sign-in was not verified.");
  return { credentialId: verified.authenticationInfo.credentialID, newCounter: verified.authenticationInfo.newCounter };
}
