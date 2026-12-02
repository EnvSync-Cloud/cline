/** Pull the WebAuthn challenge out of clientDataJSON. The browser response does not echo it as a field. */
export function challengeFromClientData(response: unknown): string {
  if (!response || typeof response !== "object" || !("response" in response)) throw new Error("Passkey response was empty.");
  const inner = (response as { response?: { clientDataJSON?: string } }).response;
  const encoded = inner?.clientDataJSON;
  if (!encoded) throw new Error("Passkey response was empty.");
  let parsed: { challenge?: string };
  try {
    parsed = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")) as { challenge?: string };
  } catch {
    throw new Error("Passkey response was empty.");
  }
  if (!parsed.challenge) throw new Error("Passkey response was empty.");
  return parsed.challenge;
}
