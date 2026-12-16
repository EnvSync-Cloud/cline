import { lookup } from "node:dns/promises";
import https from "node:https";
import { isIP } from "node:net";
import { CimdDocumentError, canonicalCimdClientId, cimdCacheTtlSeconds, cimdHostnameBlocked, parseCimdDocument, type CimdDocument } from "@cline/helpers";
import { isPrivateAddress } from "@cline/integrations";

export const CIMD_BODY_LIMIT = 64 * 1024;
export const CIMD_TIMEOUT_MS = 3_000;

export type CimdAddress = { address: string; family: number };

export type CimdHttpResponse = {
  status: number;
  headers: { get(name: string): string | null };
  body: Uint8Array;
};

export type CimdFetchTransport = {
  lookup?: (hostname: string) => Promise<CimdAddress[]>;
  request?: (url: URL, addresses: CimdAddress[]) => Promise<CimdHttpResponse>;
};

/** True for loopback, private, link-local, CGNAT, multicast, and IPv6 special-use addresses. */
export function cimdAddressBlocked(address: string): boolean {
  return isPrivateAddress(address);
}

function headerMap(headers: NodeJS.Dict<string | string[] | undefined>): CimdHttpResponse["headers"] {
  return {
    get(name: string) {
      const value = headers[name.toLowerCase()];
      if (Array.isArray(value)) return value[0] ?? null;
      return value ?? null;
    },
  };
}

/** GET that does not follow redirects. The connection uses only `addresses` (DNS pin). */
export function httpsCimdRequest(url: URL, addresses: CimdAddress[]): Promise<CimdHttpResponse> {
  return new Promise((resolve, reject) => {
    const req = https.request(
      url,
      {
        method: "GET",
        headers: { accept: "application/json", "user-agent": "Cline-CIMD" },
        timeout: CIMD_TIMEOUT_MS,
        servername: url.hostname,
        lookup: (_hostname, options, callback) => {
          if (options.all) {
            callback(null, addresses);
            return;
          }
          const first = addresses[0];
          if (!first) {
            callback(new Error("No address"), "", 4);
            return;
          }
          callback(null, first.address, first.family);
        },
      },
      (res) => {
        const chunks: Buffer[] = [];
        let size = 0;
        res.on("data", (chunk: Buffer) => {
          size += chunk.length;
          if (size > CIMD_BODY_LIMIT) {
            req.destroy(new Error("Client metadata document is too large."));
            return;
          }
          chunks.push(chunk);
        });
        res.on("end", () => {
          resolve({ status: res.statusCode ?? 0, headers: headerMap(res.headers), body: Buffer.concat(chunks) });
        });
      },
    );
    req.on("timeout", () => req.destroy(new Error("Client metadata document timed out.")));
    req.on("error", reject);
    req.end();
  });
}

async function resolveHost(hostname: string): Promise<CimdAddress[]> {
  const records = await lookup(hostname, { all: true, verbatim: true });
  return records.map((record) => ({ address: record.address, family: record.family }));
}

function jsonMedia(contentType: string | null): boolean {
  return contentType?.split(";")[0]?.trim().toLowerCase() === "application/json";
}

/** Fetch and validate one CIMD document. Private addresses are rejected in every environment. */
export async function fetchCimdDocument(clientId: string, transport: CimdFetchTransport = {}): Promise<{ document: CimdDocument; ttlSeconds: number }> {
  const canonical = canonicalCimdClientId(clientId);
  if (!canonical) throw new CimdDocumentError("Client metadata URL is not allowed.");
  const url = new URL(canonical);
  if (cimdHostnameBlocked(url.hostname)) throw new CimdDocumentError("Client metadata host is not allowed.");
  let addresses: CimdAddress[];
  try {
    addresses = await (transport.lookup ?? resolveHost)(url.hostname);
  } catch (error) {
    if (error instanceof CimdDocumentError) throw error;
    throw new CimdDocumentError("Could not resolve the client metadata host.");
  }
  if (addresses.length === 0 || addresses.some((record) => isIP(record.address) === 0 || cimdAddressBlocked(record.address))) {
    throw new CimdDocumentError("Client metadata host is not allowed.");
  }
  let response: CimdHttpResponse;
  try {
    response = await (transport.request ?? httpsCimdRequest)(url, addresses);
  } catch (error) {
    if (error instanceof CimdDocumentError) throw error;
    const message = error instanceof Error ? error.message : "";
    if (message.includes("too large") || message.includes("timed out")) throw new CimdDocumentError(message);
    throw new CimdDocumentError("Client metadata document was rejected.");
  }
  if (response.status >= 300 && response.status < 400) throw new CimdDocumentError("Client metadata document redirected.");
  if (response.status !== 200) throw new CimdDocumentError("Client metadata document was rejected.");
  if (response.body.byteLength > CIMD_BODY_LIMIT) throw new CimdDocumentError("Client metadata document is too large.");
  if (!jsonMedia(response.headers.get("content-type"))) throw new CimdDocumentError("Client metadata document is not JSON.");
  let json: unknown;
  try {
    json = JSON.parse(Buffer.from(response.body).toString("utf8")) as unknown;
  } catch {
    throw new CimdDocumentError("Client metadata document must be a JSON object.");
  }
  return {
    document: parseCimdDocument(json, canonical),
    ttlSeconds: cimdCacheTtlSeconds(response.headers.get("cache-control"), response.headers.get("expires")),
  };
}
