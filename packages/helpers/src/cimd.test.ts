import assert from "node:assert/strict";
import test from "node:test";
import { CimdDocumentError, canonicalCimdClientId, cimdCacheTtlSeconds, oauthClientAuthenticated, parseCimdDocument } from "./cimd.js";

const URL_ID = "https://example.com/oauth/client.json";

function document(extra: Record<string, unknown> = {}) {
  return {
    client_id: URL_ID,
    client_name: "Example",
    redirect_uris: ["https://example.com/callback"],
    ...extra,
  };
}

test("canonical CIMD client ids are https URLs with a path", () => {
  assert.equal(canonicalCimdClientId(URL_ID), URL_ID);
  assert.equal(canonicalCimdClientId("https://example.com"), null);
  assert.equal(canonicalCimdClientId("https://example.com/"), null);
  assert.equal(canonicalCimdClientId("https://example.com/c.json?v=1"), null);
  assert.equal(canonicalCimdClientId("https://example.com/c.json#x"), null);
  assert.equal(canonicalCimdClientId("https://user:pass@example.com/c.json"), null);
  assert.equal(canonicalCimdClientId("http://example.com/c.json"), null);
  assert.equal(canonicalCimdClientId("https://1.2.3.4/c.json"), null);
  assert.equal(canonicalCimdClientId("https://localhost/c.json"), null);
  assert.equal(canonicalCimdClientId("https://app.localhost/c.json"), null);
  assert.equal(canonicalCimdClientId("https://example.com:443/c.json"), null);
});

test("parseCimdDocument requires an exact client_id and a public auth method", () => {
  const parsed = parseCimdDocument(document(), URL_ID);
  assert.equal(parsed.clientName, "Example");
  assert.deepEqual(parsed.scopes, ["read", "write", "issues:create", "comments:create"]);
  assert.throws(() => parseCimdDocument(document({ client_id: "https://other.example/c.json" }), URL_ID), CimdDocumentError);
  assert.throws(() => parseCimdDocument(document({ client_name: "  " }), URL_ID), CimdDocumentError);
  assert.throws(() => parseCimdDocument(document({ token_endpoint_auth_method: "private_key_jwt" }), URL_ID), CimdDocumentError);
  assert.throws(() => parseCimdDocument(document({ token_endpoint_auth_method: "client_secret_basic" }), URL_ID), CimdDocumentError);
  assert.throws(() => parseCimdDocument(document({ grant_types: ["authorization_code", "client_credentials"] }), URL_ID), CimdDocumentError);
  assert.throws(() => parseCimdDocument(document({ redirect_uris: ["http://evil.example/callback"] }), URL_ID), CimdDocumentError);
  assert.throws(() => parseCimdDocument(document({ client_uri: "http://example.com" }), URL_ID), CimdDocumentError);
});

test("parseCimdDocument drops admin and app capabilities", () => {
  const parsed = parseCimdDocument(document({ scope: "admin app:dcr read" }), URL_ID);
  assert.deepEqual(parsed.scopes, ["read"]);
  const empty = parseCimdDocument(document({ scope: "admin app:m2m" }), URL_ID);
  assert.deepEqual(empty.scopes, ["read"]);
  const local = parseCimdDocument(document({ redirect_uris: ["http://127.0.0.1:8787/callback"] }), URL_ID);
  assert.deepEqual(local.redirectUris, ["http://127.0.0.1:8787/callback"]);
});

test("cimd cache ttl honors max-age, expires, and the 24 hour cap", () => {
  const now = Date.parse("2026-01-01T00:00:00Z");
  assert.equal(cimdCacheTtlSeconds("max-age=120", null, now), 120);
  assert.equal(cimdCacheTtlSeconds("public, max-age=999999", null, now), 86400);
  assert.equal(cimdCacheTtlSeconds("no-store", null, now), 0);
  assert.equal(cimdCacheTtlSeconds(null, "Thu, 01 Jan 2026 00:05:00 GMT", now), 300);
  assert.equal(cimdCacheTtlSeconds(null, null, now), 300);
});

test("public clients accept only an empty secret", () => {
  const pub = { enabled: true, method: "none", hasSecretHash: false, secretMatches: false, allowPublic: true };
  assert.equal(oauthClientAuthenticated({ ...pub, presentedSecret: "" }), true);
  assert.equal(oauthClientAuthenticated({ ...pub, presentedSecret: "secret" }), false);
  assert.equal(oauthClientAuthenticated({ ...pub, presentedSecret: "", allowPublic: false }), false);
  assert.equal(oauthClientAuthenticated({ ...pub, presentedSecret: "", hasSecretHash: true }), false);
  assert.equal(oauthClientAuthenticated({ enabled: true, method: "client_secret_post", hasSecretHash: true, presentedSecret: "secret", secretMatches: true, allowPublic: false }), true);
  assert.equal(oauthClientAuthenticated({ enabled: false, method: "client_secret_post", hasSecretHash: true, presentedSecret: "secret", secretMatches: true, allowPublic: false }), false);
});
