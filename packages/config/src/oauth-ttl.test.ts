import assert from "node:assert/strict";
import test from "node:test";
import {
  DEFAULT_OAUTH_ACCESS_TTL_SECONDS,
  DEFAULT_OAUTH_M2M_TTL_SECONDS,
  DEFAULT_OAUTH_REFRESH_TTL_SECONDS,
  oauthAccessTtlSeconds,
  oauthM2mTtlSeconds,
  oauthRefreshTtlSeconds,
} from "./constants.js";

const DAY = 60 * 60 * 24;

test("MCP OAuth defaults are 30-day access, 90-day refresh, and 30-day machine tokens", () => {
  assert.equal(DEFAULT_OAUTH_ACCESS_TTL_SECONDS, 30 * DAY);
  assert.equal(DEFAULT_OAUTH_REFRESH_TTL_SECONDS, 90 * DAY);
  assert.equal(DEFAULT_OAUTH_M2M_TTL_SECONDS, 30 * DAY);
  assert.equal(oauthAccessTtlSeconds({}), DEFAULT_OAUTH_ACCESS_TTL_SECONDS);
  assert.equal(oauthRefreshTtlSeconds({}), DEFAULT_OAUTH_REFRESH_TTL_SECONDS);
  assert.equal(oauthM2mTtlSeconds({}), DEFAULT_OAUTH_M2M_TTL_SECONDS);
});

test("OAuth TTL env vars override the defaults and reject out-of-range values", () => {
  const env = {
    OAUTH_ACCESS_TTL_SECONDS: String(7 * DAY),
    OAUTH_REFRESH_TTL_SECONDS: String(120 * DAY),
    OAUTH_M2M_TTL_SECONDS: String(14 * DAY),
  } as NodeJS.ProcessEnv;
  assert.equal(oauthAccessTtlSeconds(env), 7 * DAY);
  assert.equal(oauthRefreshTtlSeconds(env), 120 * DAY);
  assert.equal(oauthM2mTtlSeconds(env), 14 * DAY);
  assert.equal(oauthAccessTtlSeconds({ OAUTH_ACCESS_TTL_SECONDS: "30" } as NodeJS.ProcessEnv), DEFAULT_OAUTH_ACCESS_TTL_SECONDS);
  assert.equal(oauthAccessTtlSeconds({ OAUTH_ACCESS_TTL_SECONDS: "nope" } as NodeJS.ProcessEnv), DEFAULT_OAUTH_ACCESS_TTL_SECONDS);
  assert.equal(oauthM2mTtlSeconds({ OAUTH_M2M_TTL_SECONDS: "" } as NodeJS.ProcessEnv), DEFAULT_OAUTH_M2M_TTL_SECONDS);
});
