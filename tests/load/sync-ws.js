import { sleep } from "k6";
import http from "k6/http";
import { Rate, Trend } from "k6/metrics";
import { WebSocket } from "k6/websockets";
import encoding from "k6/encoding";
import {
  BASE_URL,
  docChannel,
  maxVus,
  pick,
  prepare,
  renderSummary,
  stagesFor,
  summaryTrendStats,
  suiteThresholds,
  syncSocketUrl,
} from "./config.js";

// Yjs updates inserting text into Y.Text "cline-plain". Generated with the repo's yjs
// (clientIDs 1000-1003). Awareness blobs are y-protocols awareness updates (one client each).
const UPDATE_B64 = [
  "AQHoBwAEAQtjbGluZS1wbGFpbgxbbG9hZF0gYWxwaGEA",
  "AQHpBwAEAQtjbGluZS1wbGFpbgtbbG9hZF0gYmV0YQA=",
  "AQHqBwAEAQtjbGluZS1wbGFpbgxbbG9hZF0gZ2FtbWEA",
  "AQHrBwAEAQtjbGluZS1wbGFpbgxbbG9hZF0gZGVsdGEA",
];
const AWARENESS_B64 = [
  "AdAPASx7InVzZXIiOnsibmFtZSI6ImxvYWQtYSIsImNvbG9yIjoiIzVlNmFkMiJ9fQ==",
  "AdEPASx7InVzZXIiOnsibmFtZSI6ImxvYWQtYiIsImNvbG9yIjoiIzVlNmFkMiJ9fQ==",
  "AdIPASx7InVzZXIiOnsibmFtZSI6ImxvYWQtYyIsImNvbG9yIjoiIzVlNmFkMiJ9fQ==",
];

const syncErrors = new Rate("sync_errors");
const authOk = new Rate("sync_auth_ok");
const connectMs = new Trend("sync_connect_ms");
const rttMs = new Trend("sync_rtt_ms");

export const options = {
  summaryTrendStats,
  scenarios: {
    sync: {
      executor: "ramping-vus",
      exec: "sync",
      startVUs: 0,
      stages: stagesFor(Math.max(1, Math.ceil(maxVus() * 0.3))),
      gracefulRampDown: "8s",
      tags: { scenario: "sync" },
    },
  },
  thresholds: suiteThresholds(["sync"]),
};

export function setup() {
  return prepare();
}

function writeVarUint(bytes, value) {
  let n = value >>> 0;
  while (n > 127) {
    bytes.push((n & 0x7f) | 0x80);
    n = Math.floor(n / 128);
  }
  bytes.push(n & 0x7f);
}

function writeVarString(bytes, text) {
  const encoded = [];
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code < 0x80) encoded.push(code);
    else if (code < 0x800) encoded.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
    else encoded.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
  }
  writeVarUint(bytes, encoded.length);
  for (let i = 0; i < encoded.length; i++) bytes.push(encoded[i]);
}

function writeBytes(bytes, payload) {
  writeVarUint(bytes, payload.length);
  for (let i = 0; i < payload.length; i++) bytes.push(payload[i]);
}

function frame(parts) {
  return new Uint8Array(parts).buffer;
}

function authFrame(docName, token) {
  const bytes = [];
  writeVarString(bytes, docName);
  writeVarUint(bytes, 2);
  writeVarUint(bytes, 0);
  writeVarString(bytes, token);
  writeVarString(bytes, "4.9.0");
  return frame(bytes);
}

function syncStep1(docName) {
  const bytes = [];
  writeVarString(bytes, docName);
  writeVarUint(bytes, 0);
  writeVarUint(bytes, 0);
  writeVarUint(bytes, 1);
  bytes.push(0);
  return frame(bytes);
}

function syncUpdate(docName, update) {
  const bytes = [];
  writeVarString(bytes, docName);
  writeVarUint(bytes, 0);
  writeVarUint(bytes, 2);
  writeBytes(bytes, update);
  return frame(bytes);
}

function awarenessFrame(docName, payload) {
  const bytes = [];
  writeVarString(bytes, docName);
  writeVarUint(bytes, 1);
  writeBytes(bytes, payload);
  return frame(bytes);
}

function decodeB64(value) {
  const raw = encoding.b64decode(value, "std");
  return new Uint8Array(raw);
}

function toBytes(data) {
  if (data instanceof ArrayBuffer) return new Uint8Array(data);
  if (data && data.buffer instanceof ArrayBuffer) return new Uint8Array(data.buffer, data.byteOffset || 0, data.byteLength);
  if (typeof data === "string") {
    const out = new Uint8Array(data.length);
    for (let i = 0; i < data.length; i++) out[i] = data.charCodeAt(i) & 0xff;
    return out;
  }
  return new Uint8Array();
}

function readVarUint(bytes, offset) {
  let n = 0;
  let shift = 0;
  while (offset < bytes.length && shift <= 28) {
    const b = bytes[offset++];
    n += (b & 0x7f) * 2 ** shift;
    if ((b & 0x80) === 0) return { n, offset };
    shift += 7;
  }
  return null;
}

function readVarString(bytes, offset) {
  const len = readVarUint(bytes, offset);
  if (!len) return null;
  const end = len.offset + len.n;
  if (end > bytes.length) return null;
  let text = "";
  for (let i = len.offset; i < end; i++) text += String.fromCharCode(bytes[i]);
  return { text, offset: end };
}

function parseFrame(bytes) {
  if (bytes.length === 1) return { type: bytes[0], authType: -1, scope: "" };
  const name = readVarString(bytes, 0);
  if (!name) return null;
  const type = readVarUint(bytes, name.offset);
  if (!type) return null;
  let authType = -1;
  let scope = "";
  if (type.n === 2) {
    const sub = readVarUint(bytes, type.offset);
    if (sub) {
      authType = sub.n;
      const reason = readVarString(bytes, sub.offset);
      if (reason) scope = reason.text;
    }
  }
  return { type: type.n, authType, scope };
}

function refreshToken(data) {
  if (__ENV.LOAD_WS_TOKEN) return __ENV.LOAD_WS_TOKEN;
  if (!data.session) return data.wsToken || "";
  const res = http.get(`${BASE_URL}/api/realtime/token`, {
    headers: { Cookie: `cline_session=${data.session}` },
    tags: { scenario: "sync", name: "ws_token" },
    timeout: "10s",
  });
  if (res.status !== 200) return "";
  return res.json("token") || "";
}

export function sync(data) {
  const docId = pick(data.docIds, __VU + __ITER);
  const token = refreshToken(data);
  if (!docId || !token) {
    syncErrors.add(true);
    authOk.add(false);
    if (__ITER < 2) console.log(`sync missing ${!docId ? "doc" : "token"}`);
    sleep(1);
    return;
  }
  const docName = docChannel(docId);
  const started = Date.now();
  const url = syncSocketUrl(docName);
  const ws = new WebSocket(url);
  if ("binaryType" in ws) ws.binaryType = "arraybuffer";
  let settled = false;
  let authed = false;
  let updateSentAt = 0;
  const finish = (ok) => {
    if (settled) return;
    settled = true;
    authed = ok;
    authOk.add(ok);
    syncErrors.add(!ok);
  };
  ws.addEventListener("open", () => {
    connectMs.add(Date.now() - started);
    ws.send(authFrame(docName, token));
    setTimeout(() => {
      try {
        ws.close();
      } catch (_err) {
        /* already closed */
      }
    }, 8000);
  });
  ws.addEventListener("message", (event) => {
    const bytes = toBytes(event.data);
    if (bytes.length === 1 && bytes[0] === 9) {
      ws.send(new Uint8Array([10]).buffer);
      return;
    }
    const msg = parseFrame(bytes);
    if (!msg) return;
    if (msg.type === 2 && msg.authType === 2) {
      finish(true);
      ws.send(syncStep1(docName));
      const update = decodeB64(UPDATE_B64[(__VU + __ITER) % UPDATE_B64.length]);
      updateSentAt = Date.now();
      ws.send(syncUpdate(docName, update));
      const burst = 1 + (__ITER % AWARENESS_B64.length);
      for (let i = 0; i < burst; i++) {
        ws.send(awarenessFrame(docName, decodeB64(AWARENESS_B64[i])));
      }
      return;
    }
    if (msg.type === 2 && msg.authType === 1) {
      if (__ITER < 2) console.log(`sync denied ${msg.scope}`);
      finish(false);
      ws.close();
      return;
    }
    if (msg.type === 8 && updateSentAt) {
      rttMs.add(Date.now() - updateSentAt);
      updateSentAt = 0;
      setTimeout(() => {
        try {
          ws.close();
        } catch (_err) {
          /* already closed */
        }
      }, 400);
    }
  });
  ws.addEventListener("error", () => {
    if (__ITER < 2) console.log(`sync socket error ${url}`);
    finish(false);
  });
  ws.addEventListener("close", () => {
    if (!authed) finish(false);
  });
}

export default function (data) {
  sync(data);
}

export function handleSummary(data) {
  return renderSummary("sync-ws", data);
}
