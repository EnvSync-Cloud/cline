import { check } from "k6";
import http from "k6/http";
import { Rate, Trend } from "k6/metrics";
import {
  BASE_URL,
  PRIORITIES,
  STATES,
  authHeaders,
  maxVus,
  okStatuses,
  patForVu,
  pick,
  prepare,
  rateLimited,
  renderSummary,
  stagesFor,
  summaryTrendStats,
  suiteThresholds,
  think,
} from "./config.js";

http.setResponseCallback(okStatuses);

const boardErrors = new Rate("board_errors");
const boardTrend = new Trend("board_req_ms");

export const options = {
  summaryTrendStats,
  scenarios: {
    board: {
      executor: "ramping-vus",
      exec: "board",
      startVUs: 0,
      stages: stagesFor(maxVus()),
      gracefulRampDown: "5s",
      tags: { scenario: "board" },
    },
  },
  thresholds: suiteThresholds(["board"]),
};

export function setup() {
  return prepare({ httpVus: maxVus() });
}

function note(res) {
  boardTrend.add(res.timings.duration);
  const limited = res.status === 429;
  rateLimited.add(limited);
  if (limited) {
    boardErrors.add(false);
    return false;
  }
  const ok = res.status >= 200 && res.status < 300;
  boardErrors.add(!ok);
  if (!ok && __ITER < 2) {
    const body = String(res.body || "").slice(0, 240);
    console.log(`board ${res.request.method} ${res.status} ${body}`);
  }
  return ok;
}

export function board(data) {
  const params = authHeaders(patForVu(data), "board");
  const cycleId = pick(data.cycleIds, __VU);
  const nextCycle = pick(data.cycleIds, __VU + 1) || cycleId;
  const stamp = `${__VU}-${__ITER}-${Date.now()}`;
  const title = `${data.prefix} ${stamp}`;
  const due = __ITER % 2 === 0 ? "2026-12-18" : "2026-12-28";
  const start = "2026-12-01";
  const created = http.post(
    `${BASE_URL}/api/v1/issues`,
    JSON.stringify({
      title,
      description: `${data.prefix} board/gantt/cycle edit`,
      state: "Backlog",
      priority: "medium",
      teamId: data.teamId || null,
      projectId: data.projectId || null,
      cycleId: cycleId || null,
      dueDate: due,
    }),
    params,
  );
  const createdOk = note(created);
  check(created, { "issue created": (res) => res.status === 201 });
  const issueId = createdOk ? created.json("id") : "";
  if (issueId) {
    const state = STATES[__ITER % STATES.length];
    const priority = PRIORITIES[(__ITER + 1) % PRIORITIES.length];
    const batch = [
      ["PATCH", `${BASE_URL}/api/v1/issues/${issueId}`, JSON.stringify({ state, dueDate: due, cycleId: nextCycle || null, priority }), params],
    ];
    if (data.projectId) {
      batch.push(["PATCH", `${BASE_URL}/api/v1/projects/${data.projectId}`, JSON.stringify({ startDate: start, targetDate: "2026-12-31" }), params]);
    }
    const team = encodeURIComponent(data.teamId || "");
    const project = encodeURIComponent(data.projectId || "");
    const cycle = encodeURIComponent(cycleId || "");
    batch.push(
      ["GET", `${BASE_URL}/api/v1/issues?teamId=${team}&projectId=${project}&cycleId=${cycle}`, null, params],
      ["GET", `${BASE_URL}/api/v1/cycles?teamId=${team}`, null, params],
      ["GET", `${BASE_URL}/api/v1/projects?teamId=${team}`, null, params],
    );
    const responses = http.batch(batch);
    responses.forEach((res, index) => {
      note(res);
      if (index === 0) check(res, { "issue patched": (row) => row.status === 200 });
    });
  }
  think();
}

export default function (data) {
  board(data);
}

export function handleSummary(data) {
  return renderSummary("board-edits", data);
}
