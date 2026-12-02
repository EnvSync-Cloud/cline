import crypto from "k6/crypto";
import http from "k6/http";
import { Rate } from "k6/metrics";
import { BASE_URL, LOAD_PREFIX, maxVus, prepare, renderSummary, splitVus, summaryTrendStats, suiteThresholds, webhookRate, arrivalDuration } from "./config.js";

const webhookErrors = new Rate("webhook_errors");

const parts = splitVus(maxVus());

export const options = {
  summaryTrendStats,
  scenarios: {
    webhooks: {
      executor: "constant-arrival-rate",
      exec: "webhooks",
      rate: webhookRate(parts.webhooks),
      timeUnit: "1s",
      duration: arrivalDuration(),
      preAllocatedVUs: Math.max(1, parts.webhooks),
      maxVUs: Math.max(2, parts.webhooks * 4),
      tags: { scenario: "webhooks" },
    },
  },
  thresholds: suiteThresholds(["webhooks"]),
};

export function setup() {
  return prepare();
}

function hmacSha256(secret, body) {
  return crypto.hmac("sha256", secret, body, "hex");
}

function postSigned(url, body, headers) {
  const res = http.post(url, body, {
    headers: Object.assign({ "Content-Type": "application/json" }, headers),
    tags: { scenario: "webhooks" },
    timeout: "15s",
  });
  const ok = res.status === 200 || res.status === 202;
  webhookErrors.add(!ok);
  if (!ok && __ITER < 3) console.log(`webhook ${res.status} ${url} ${String(res.body || "").slice(0, 180)}`);
  return res;
}

export function webhooks() {
  const githubSecret = __ENV.LOAD_GITHUB_SECRET || __ENV.GITHUB_WEBHOOK_SECRET || "";
  const betterSecret = __ENV.LOAD_BETTERSTACK_SECRET || __ENV.BETTERSTACK_WEBHOOK_SECRET || "";
  const genericSecret = __ENV.LOAD_GENERIC_SECRET || __ENV.LOAD_WEBHOOK_SECRET || "";
  const provider = __ENV.LOAD_WEBHOOK_PROVIDER || "sentry";
  const genericHeader = (__ENV.LOAD_WEBHOOK_HEADER || "sentry-hook-signature").toLowerCase();
  let sent = 0;
  const id = `load-${__VU}-${__ITER}-${Date.now()}`;

  if (githubSecret) {
    const body = JSON.stringify({ zen: `${LOAD_PREFIX} ping`, hook_id: __VU, repository: { full_name: "cline/load-test" } });
    postSigned(`${BASE_URL}/api/webhooks/github`, body, {
      "X-GitHub-Event": "ping",
      "X-GitHub-Delivery": id,
      "X-Hub-Signature-256": `sha256=${hmacSha256(githubSecret, body)}`,
    });
    sent += 1;
  }

  if (betterSecret) {
    const body = JSON.stringify({
      data: { id, type: "incident", attributes: { name: `${LOAD_PREFIX} incident ${id}`, url: "https://uptime.betterstack.com/incidents/load" } },
    });
    postSigned(`${BASE_URL}/api/webhooks/betterstack`, body, {
      "X-Signature": `sha256=${hmacSha256(betterSecret, body)}`,
    });
    sent += 1;
  }

  if (genericSecret) {
    const body = JSON.stringify({
      action: "created",
      data: { issue: { id, title: `${LOAD_PREFIX} sentry ${id}` } },
    });
    const headers = {
      "x-event-type": "issue",
      "sentry-hook-resource": "issue",
    };
    headers[genericHeader] = `sha256=${hmacSha256(genericSecret, body)}`;
    postSigned(`${BASE_URL}/api/webhooks/${provider}`, body, headers);
    sent += 1;
  }

  if (sent === 0) webhookErrors.add(false);
}

export default function () {
  webhooks();
}

export function handleSummary(data) {
  return renderSummary("webhook-burst", data);
}
