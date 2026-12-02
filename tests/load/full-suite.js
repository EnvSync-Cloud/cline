import { board as boardFn } from "./board-edits.js";
import {
  arrivalDuration,
  maxVus,
  prepare,
  renderSummary,
  splitVus,
  stagesFor,
  summaryTrendStats,
  suiteThresholds,
  webhookRate,
} from "./config.js";
import { sync as syncFn } from "./sync-ws.js";
import { webhooks as webhooksFn } from "./webhook-burst.js";

const parts = splitVus(maxVus());

export const options = {
  summaryTrendStats,
  scenarios: {
    board: {
      executor: "ramping-vus",
      exec: "board",
      startVUs: 0,
      stages: stagesFor(parts.board),
      gracefulRampDown: "5s",
      tags: { scenario: "board" },
    },
    sync: {
      executor: "ramping-vus",
      exec: "sync",
      startVUs: 0,
      stages: stagesFor(parts.sync),
      gracefulRampDown: "8s",
      tags: { scenario: "sync" },
    },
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
  thresholds: suiteThresholds(["board", "sync", "webhooks"]),
};

export function setup() {
  return prepare({ httpVus: parts.board });
}

export function board(data) {
  boardFn(data);
}

export function sync(data) {
  syncFn(data);
}

export function webhooks(data) {
  webhooksFn(data);
}

export function handleSummary(data) {
  return renderSummary("full-suite", data);
}
