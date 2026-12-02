import crypto from "k6/crypto";
import http from "k6/http";
import { Rate } from "k6/metrics";
import { BASE_URL, LOAD_PREFIX, arrivalDuration, maxVus, okStatuses, prepare, rateLimited, renderSummary, splitVus, summaryTrendStats, suiteThresholds, webhookRate } from "./config.js";

http.setResponseCallback(okStatuses);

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
    responseCallback: okStatuses,
  });
  const limited = res.status === 429;
  rateLimited.add(limited);
  if (limited) {
    webhookErrors.add(false);
    return res;
  }
  const ok = res.status === 200 || res.status === 202;
  webhookErrors.add(!ok);
  if (!ok && __ITER < 3) console.log(`webhook ${res.status} ${url}`);
  return res;
}

function signHeader(signature, secret, body) {
  if (signature === "token") return secret;
  const algo = signature === "hmac-sha1" ? "sha1" : "sha256";
  const hex = crypto.hmac(algo, secret, body, "hex");
  if (signature === "hmac-sha256") return `sha256=${hex}`;
  return hex;
}

export function webhooks(data) {
  const githubSecret = __ENV.LOAD_GITHUB_SECRET || __ENV.GITHUB_WEBHOOK_SECRET || "";
  const betterSecret = __ENV.LOAD_BETTERSTACK_SECRET || __ENV.BETTERSTACK_WEBHOOK_SECRET || "";
  const genericSecret = __ENV.LOAD_GENERIC_SECRET || __ENV.LOAD_WEBHOOK_SECRET || "";
  const provider = __ENV.LOAD_WEBHOOK_PROVIDER || "sentry";
  const genericHeader = (__ENV.LOAD_WEBHOOK_HEADER || "sentry-hook-signature").toLowerCase();
  const seeded = (data && data.webhook) || null;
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

  if (seeded && seeded.secret && seeded.slug && (!genericSecret || seeded.slug !== provider)) {
    const slug = String(seeded.slug);
    const payload = {
      action: "created",
      event_type: "PING",
      status: "ok",
      file_key: id,
      file_name: `${LOAD_PREFIX} ${slug}`,
      data: { issue: { id, title: `${LOAD_PREFIX} ${slug} ${id}` } },
    };
    if (slug === "figma") payload.passcode = seeded.secret;
    const body = JSON.stringify(payload);
    const headers = { "x-event-type": "ping" };
    headers[String(seeded.header || "x-signature").toLowerCase()] = signHeader(seeded.signature, seeded.secret, body);
    postSigned(`${BASE_URL}/api/webhooks/${slug}`, body, headers);
    sent += 1;
  }

  if (sent === 0) webhookErrors.add(false);
}

export default function (data) {
  webhooks(data);
}

export function handleSummary(data) {
  return renderSummary("webhook-burst", data);
}
