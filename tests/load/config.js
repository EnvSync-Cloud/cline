// Shared k6 settings for tests/load. Plain JS, no build step.
// API_RATE_LIMIT is 120 requests/minute per PAT. Setup mints a pool of PATs
// so each VU has its own budget. 429s are rate_limited, not failures.

import { sleep as k6Sleep } from "k6";
import http from "k6/http";
import { Rate } from "k6/metrics";

export const rateLimited = new Rate("rate_limited");
export const okStatuses = http.expectedStatuses({ min: 200, max: 399 }, 429);

export const summaryTrendStats = ["avg", "min", "med", "p(90)", "p(95)", "p(99)", "max"];

export const BASE_URL = (__ENV.BASE_URL || "http://localhost:3000").replace(/\/$/, "");
export const SYNC_URL = (__ENV.SYNC_URL || "ws://localhost:1234").replace(/\/$/, "");
export const LOAD_PREFIX = __ENV.LOAD_PREFIX || "[load]";

export const STATES = ["Todo", "In Progress", "Done", "Backlog"];
export const PRIORITIES = ["none", "low", "medium", "high", "urgent"];

// open() must be called directly in init. k6 resolves the path from the script directory (tests/load).
const seed = JSON.parse(open(".seed.json"));

export function profileName() {
  const name = String(__ENV.LOAD_PROFILE || "full").toLowerCase();
  if (name === "smoke" || name === "medium" || name === "full") return name;
  return "full";
}

export function maxVus() {
  if (__ENV.MAX_VUS) {
    const n = Number(__ENV.MAX_VUS);
    if (Number.isFinite(n) && n > 0) return Math.floor(n);
  }
  const name = profileName();
  if (name === "smoke") return 5;
  if (name === "medium") return 50;
  return 200;
}

/** Wall-clock length of a profile, before per-scenario VU splits. */
export function arrivalDuration() {
  if (__ENV.LOAD_DURATION) return String(__ENV.LOAD_DURATION);
  const name = profileName();
  if (name === "smoke") return "30s";
  if (name === "medium") return "3m";
  return "8m";
}

/**
 * Ramping-VU stages.
 * full: 0 → 50 → 150 → 200 (scaled to `target`) over about 8 minutes.
 * LOAD_DURATION replaces the schedule with a short ramp, a hold, and a ramp-down.
 */
export function stagesFor(target) {
  const cap = Math.max(1, Math.floor(target || 1));
  const name = profileName();
  if (__ENV.LOAD_DURATION) {
    return [
      { duration: "5s", target: cap },
      { duration: String(__ENV.LOAD_DURATION), target: cap },
      { duration: "5s", target: 0 },
    ];
  }
  if (name === "smoke") {
    return [
      { duration: "5s", target: cap },
      { duration: "20s", target: cap },
      { duration: "5s", target: 0 },
    ];
  }
  if (name === "medium") {
    const mid = Math.max(1, Math.round(cap * 0.4));
    return [
      { duration: "30s", target: mid },
      { duration: "30s", target: cap },
      { duration: "90s", target: cap },
      { duration: "30s", target: 0 },
    ];
  }
  const scale = cap / 200;
  const step = (n) => Math.max(1, Math.round(n * scale));
  return [
    { duration: "1m", target: step(50) },
    { duration: "2m", target: step(150) },
    { duration: "3m", target: step(200) },
    { duration: "1m", target: step(200) },
    { duration: "1m", target: 0 },
  ];
}

/** board ~50%, sync ~30%, webhooks the rest. Tiny budgets still get 1 VU each. */
export function splitVus(total) {
  const max = Math.max(1, Math.floor(total || 1));
  if (max < 3) return { board: 1, sync: 1, webhooks: 1, total: max };
  const board = Math.max(1, Math.floor(max * 0.5));
  const sync = Math.max(1, Math.floor(max * 0.3));
  const webhooks = Math.max(1, max - board - sync);
  return { board, sync, webhooks, total: max };
}

export function webhookRate(vus) {
  const name = profileName();
  const n = Math.max(1, vus || 1);
  if (name === "smoke") return n;
  if (name === "medium") return Math.max(5, n);
  return Math.max(20, n * 2);
}

export function csv(value) {
  if (!value) return [];
  return String(value)
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);
}

export function patList() {
  if (__ENV.LOAD_PAT) return [String(__ENV.LOAD_PAT)];
  if (Array.isArray(seed.pats) && seed.pats.length) return seed.pats.filter(Boolean);
  if (seed.pat) return [seed.pat];
  return [];
}

export function prepare(extra) {
  const pats = patList();
  const pat = pats[0] || "";
  if (!pat) throw new Error("LOAD_PAT is empty. Run tests/load/setup.mjs first.");
  const session = __ENV.LOAD_SESSION || seed.sessionToken || "";
  let wsToken = __ENV.LOAD_WS_TOKEN || "";
  if (!wsToken && session) {
    const res = http.get(`${BASE_URL}/api/realtime/token`, {
      headers: { Cookie: `cline_session=${session}` },
      tags: { scenario: "setup", name: "setup_ws_token" },
      timeout: "15s",
    });
    if (res.status === 200) wsToken = res.json("token") || "";
  }
  const teamId = __ENV.TEAM_ID || seed.teamId || "";
  const projectId = __ENV.PROJECT_ID || seed.projectId || "";
  const cycleIds = csv(__ENV.CYCLE_IDS).length ? csv(__ENV.CYCLE_IDS) : seed.cycleIds || [];
  const docIds = csv(__ENV.DOC_IDS).length ? csv(__ENV.DOC_IDS) : seed.docIds || [];
  return Object.assign(
    {
      pat,
      pats,
      session,
      wsToken,
      teamId,
      projectId,
      cycleIds,
      docIds,
      prefix: __ENV.LOAD_PREFIX || seed.prefix || LOAD_PREFIX,
      webhook: seed.webhook && seed.webhook.secret ? seed.webhook : null,
    },
    extra || {},
  );
}

/** One PAT per VU, wrapping through the pool from setup. */
export function patForVu(data) {
  const pats = data && data.pats && data.pats.length ? data.pats : patList();
  if (!pats.length) return "";
  const vu = Math.max(1, Number(__VU) || 1);
  return pats[(vu - 1) % pats.length];
}

export function authHeaders(pat, scenario) {
  return {
    headers: {
      Authorization: `Bearer ${pat}`,
      "Content-Type": "application/json",
    },
    tags: { scenario: scenario || "board" },
    timeout: "20s",
    responseCallback: okStatuses,
  };
}

/** Medium and full pause 0.5–1.5s between iterations. Smoke does not pace. */
export function think() {
  const name = profileName();
  if (name === "medium" || name === "full") k6Sleep(0.5 + Math.random());
}

export function pick(list, index) {
  if (!list || !list.length) return "";
  const i = Math.abs(Number(index) || 0) % list.length;
  return list[i];
}

export function webhookSecretsConfigured() {
  return Boolean(
    __ENV.LOAD_GITHUB_SECRET ||
      __ENV.GITHUB_WEBHOOK_SECRET ||
      __ENV.LOAD_BETTERSTACK_SECRET ||
      __ENV.BETTERSTACK_WEBHOOK_SECRET ||
      __ENV.LOAD_GENERIC_SECRET ||
      __ENV.LOAD_WEBHOOK_SECRET ||
      (seed.webhook && seed.webhook.secret),
  );
}

/** Pass the scenario names this script actually runs so empty metrics are not thresholded. */
export function suiteThresholds(names) {
  const selected = names || ["board", "sync", "webhooks"];
  const thresholds = {
    http_req_failed: ["rate<0.02"],
    http_req_duration: ["p(95)<1500"],
  };
  if (selected.indexOf("board") !== -1) {
    thresholds["http_req_failed{scenario:board}"] = ["rate<0.02"];
    thresholds["http_req_duration{scenario:board}"] = ["p(95)<1500"];
    thresholds["http_reqs{scenario:board}"] = ["count>=0"];
    thresholds["iterations{scenario:board}"] = ["count>=0"];
    thresholds["iteration_duration{scenario:board}"] = ["avg>=0"];
    thresholds.board_errors = ["rate<0.02"];
  }
  if (selected.indexOf("sync") !== -1) {
    thresholds["http_req_failed{scenario:sync}"] = ["rate<0.02"];
    thresholds["http_reqs{scenario:sync}"] = ["count>=0"];
    thresholds["iterations{scenario:sync}"] = ["count>=0"];
    thresholds["iteration_duration{scenario:sync}"] = ["avg>=0"];
    thresholds.sync_errors = ["rate<0.02"];
    thresholds.sync_auth_ok = ["rate>0.98"];
    thresholds.sync_rtt_ms = ["p(95)<1500"];
    thresholds.sync_connect_ms = ["p(95)<1500"];
  }
  if (selected.indexOf("webhooks") !== -1) {
    thresholds.webhook_errors = ["rate<0.02"];
    thresholds["iterations{scenario:webhooks}"] = ["count>=0"];
    thresholds["iteration_duration{scenario:webhooks}"] = ["avg>=0"];
    if (webhookSecretsConfigured()) {
      thresholds["http_req_failed{scenario:webhooks}"] = ["rate<0.02"];
      thresholds["http_req_duration{scenario:webhooks}"] = ["p(95)<1500"];
      thresholds["http_reqs{scenario:webhooks}"] = ["count>=0"];
    }
  }
  return thresholds;
}

function num(metric, key) {
  if (!metric || !metric.values) return null;
  const value = metric.values[key];
  return typeof value === "number" ? value : null;
}

function pad(value, width) {
  const text = String(value);
  if (text.length >= width) return text;
  return text + " ".repeat(width - text.length);
}

function fixed(value, digits) {
  if (value == null || Number.isNaN(value)) return "-";
  return Number(value).toFixed(digits);
}

function scenarioNames(data) {
  const found = {};
  const metrics = data.metrics || {};
  Object.keys(metrics).forEach((key) => {
    const match = key.match(/\{scenario:([^}]+)\}/);
    if (match && match[1] && match[1] !== "setup") found[match[1]] = true;
  });
  ["board", "sync", "webhooks"].forEach((name) => {
    if (metrics[`${name}_errors`] || metrics.sync_auth_ok && name === "sync") found[name] = true;
  });
  return Object.keys(found);
}

function vuCap(scenario, scenarioFile) {
  if (scenarioFile === "full-suite") return splitVus(maxVus())[scenario] || 1;
  if (scenarioFile === "sync-ws") return Math.max(1, Math.ceil(maxVus() * 0.3));
  if (scenarioFile === "webhook-burst") return splitVus(maxVus()).webhooks;
  return maxVus();
}

function rowFor(data, scenario, scenarioFile) {
  const metrics = data.metrics || {};
  const reqs = metrics[`http_reqs{scenario:${scenario}}`];
  const httpDur = metrics[`http_req_duration{scenario:${scenario}}`];
  const rtt = scenario === "sync" ? metrics.sync_rtt_ms : null;
  const dur = rtt && num(rtt, "max") > 0 ? rtt : httpDur;
  const failed = metrics[`http_req_failed{scenario:${scenario}}`];
  const errorNames = { board: "board_errors", sync: "sync_errors", webhooks: "webhook_errors" };
  const custom = metrics[errorNames[scenario] || `${scenario}_errors`];
  const iters = metrics[`iterations{scenario:${scenario}}`];
  const iterAvgMs = num(metrics[`iteration_duration{scenario:${scenario}}`], "avg");
  const count = num(reqs, "count");
  let avgRps = num(reqs, "rate");
  let peakRps = avgRps;
  if (avgRps == null && num(iters, "count") > 0) {
    avgRps = 0;
    peakRps = 0;
  }
  const cap = vuCap(scenario, scenarioFile);
  if (count != null && iterAvgMs && num(iters, "count")) {
    const reqsPerIter = count / Math.max(num(iters, "count"), 1);
    const scaled = cap * (reqsPerIter / (iterAvgMs / 1000));
    if (Number.isFinite(scaled) && scaled > 0) peakRps = Math.max(avgRps || 0, scaled);
  }
  const errorRate = num(custom, "rate");
  const httpError = num(failed, "rate");
  return {
    scenario,
    avgRps,
    peakRps,
    p50: num(dur, "med"),
    p95: num(dur, "p(95)"),
    p99: num(dur, "p(99)"),
    errors: errorRate != null ? errorRate : httpError,
  };
}

export function renderSummary(scenarioFile, data) {
  const names = scenarioNames(data);
  const lines = [];
  lines.push(`load summary  ${scenarioFile}  profile=${profileName()}  maxVUs=${maxVus()}`);
  lines.push(pad("scenario", 12) + pad("avg rps", 10) + pad("peak rps", 10) + pad("p50 ms", 10) + pad("p95 ms", 10) + pad("p99 ms", 10) + "errors");
  if (!names.length) lines.push("(no tagged samples)");
  names.forEach((name) => {
    const row = rowFor(data, name, scenarioFile);
    lines.push(
      pad(row.scenario, 12) +
        pad(fixed(row.avgRps, 2), 10) +
        pad(fixed(row.peakRps, 2), 10) +
        pad(fixed(row.p50, 0), 10) +
        pad(fixed(row.p95, 0), 10) +
        pad(fixed(row.p99, 0), 10) +
        fixed(row.errors == null ? null : row.errors * 100, 2) +
        "%",
    );
  });
  const limited = data.metrics && data.metrics.rate_limited;
  if (limited && num(limited, "rate") != null) lines.push(`rate limited ${(num(limited, "rate") * 100).toFixed(2)}%`);
  const auth = data.metrics && data.metrics.sync_auth_ok;
  if (auth) lines.push(`sync auth ok ${(num(auth, "rate") * 100).toFixed(1)}%`);
  const rtt = data.metrics && data.metrics.sync_rtt_ms;
  if (rtt) lines.push(`sync rtt ms  p50=${fixed(num(rtt, "med"), 0)}  p95=${fixed(num(rtt, "p(95)"), 0)}`);
  const connect = data.metrics && data.metrics.sync_connect_ms;
  if (connect) lines.push(`sync connect ms  avg=${fixed(num(connect, "avg"), 0)}  p95=${fixed(num(connect, "p(95)"), 0)}`);
  lines.push("");
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const path = `tests/load/results/${scenarioFile}-${stamp}.json`;
  const out = {};
  out.stdout = lines.join("\n");
  out[path] = JSON.stringify(data);
  return out;
}

/** Hocuspocus v2 connects to the bare sync URL. The doc name is a frame prefix, and we also put it in the path. */
export function syncSocketUrl(docName) {
  return `${SYNC_URL}/${encodeURIComponent(docName)}`;
}

export function docChannel(docId) {
  return `doc:${docId}`;
}
