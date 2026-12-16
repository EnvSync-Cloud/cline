import assert from "node:assert/strict";
import test from "node:test";
import { CimdDocumentError } from "@cline/helpers";
import { cimdAddressBlocked, fetchCimdDocument, type CimdAddress, type CimdHttpResponse } from "./cimd-fetch";

const CLIENT_ID = "https://example.com/oauth/client.json";

function response(status: number, body: string, contentType = "application/json", cacheControl: string | null = null): CimdHttpResponse {
  return {
    status,
    headers: {
      get(name: string) {
        if (name.toLowerCase() === "content-type") return contentType;
        if (name.toLowerCase() === "cache-control") return cacheControl;
        return null;
      },
    },
    body: Buffer.from(body),
  };
}

const document = JSON.stringify({
  client_id: CLIENT_ID,
  client_name: "Example",
  redirect_uris: ["http://127.0.0.1:8787/callback"],
});

test("cimd address policy rejects special-use targets", () => {
  for (const address of ["127.0.0.1", "10.1.2.3", "192.168.1.1", "172.16.0.1", "100.64.0.1", "169.254.169.254", "0.0.0.0", "224.0.0.1", "::1", "fd00::1", "::ffff:127.0.0.1"]) {
    assert.equal(cimdAddressBlocked(address), true, address);
  }
  assert.equal(cimdAddressBlocked("8.8.8.8"), false);
  assert.equal(cimdAddressBlocked("1.1.1.1"), false);
});

test("fetch rejects private DNS answers before opening a connection", async () => {
  let requested = 0;
  await assert.rejects(
    () =>
      fetchCimdDocument(CLIENT_ID, {
        lookup: async () => [{ address: "10.0.0.5", family: 4 }],
        request: async () => {
          requested += 1;
          return response(200, document);
        },
      }),
    (error: unknown) => error instanceof CimdDocumentError && /not allowed/.test(error.message),
  );
  assert.equal(requested, 0);
});

test("fetch rejects redirects and non-JSON bodies", async () => {
  const lookup = async (): Promise<CimdAddress[]> => [{ address: "1.1.1.1", family: 4 }];
  await assert.rejects(
    () => fetchCimdDocument(CLIENT_ID, { lookup, request: async () => response(302, "") }),
    (error: unknown) => error instanceof CimdDocumentError && /redirected/.test(error.message),
  );
  await assert.rejects(
    () => fetchCimdDocument(CLIENT_ID, { lookup, request: async () => response(200, document, "text/plain") }),
    (error: unknown) => error instanceof CimdDocumentError && /not JSON/.test(error.message),
  );
});

test("fetch pins the checked addresses and returns the document", async () => {
  let seen: CimdAddress[] = [];
  const result = await fetchCimdDocument(CLIENT_ID, {
    lookup: async () => [{ address: "1.1.1.1", family: 4 }],
    request: async (_url, addresses) => {
      seen = addresses;
      return response(200, document, "application/json; charset=utf-8", "max-age=120");
    },
  });
  assert.deepEqual(seen, [{ address: "1.1.1.1", family: 4 }]);
  assert.equal(result.document.clientName, "Example");
  assert.equal(result.ttlSeconds, 120);
});
