import assert from "node:assert/strict";
import test from "node:test";
import { isPriorityType, preferenceEvent, quietHoursDeferral, resolveDelivery } from "./notify.js";

test("preference mapping and priority", () => {
  assert.equal(preferenceEvent("branch_linked"), "pr_review");
  assert.equal(preferenceEvent("pr_linked"), "pr_review");
  assert.equal(preferenceEvent("webhook_event"), "team_update");
  assert.equal(preferenceEvent("mention"), "mention");
  assert.equal(preferenceEvent("unknown"), "team_update");
  assert.equal(isPriorityType("mention"), true);
  assert.equal(isPriorityType("comment"), false);
});

test("defaults to in-app and holds email for a digest", () => {
  const quiet = { enabled: false, start: null, end: null, tz: null };
  const immediate = resolveDelivery({ quiet, digest: "off" });
  assert.deepEqual(immediate.channels, ["in_app"]);
  assert.deepEqual(immediate.digestChannels, []);
  assert.equal(immediate.deferUntil, null);

  const digested = resolveDelivery({
    toggles: { inApp: true, email: true, slack: true },
    quiet,
    digest: "daily",
  });
  assert.deepEqual(digested.channels, ["in_app"]);
  assert.deepEqual(digested.digestChannels, ["email", "slack"]);

  const off = resolveDelivery({ toggles: { inApp: false, email: false, slack: false }, quiet, digest: "off" });
  assert.deepEqual(off.channels, []);
});

test("quiet hours defer overnight and same-day windows", () => {
  const overnight = quietHoursDeferral(
    { enabled: true, start: "22:00:00", end: "07:00:00", tz: "UTC" },
    new Date("2026-06-15T23:30:00Z"),
  );
  assert.equal(overnight?.toISOString(), "2026-06-16T07:00:00.000Z");

  const midday = quietHoursDeferral(
    { enabled: true, start: "22:00:00", end: "07:00:00", tz: "UTC" },
    new Date("2026-06-15T12:00:00Z"),
  );
  assert.equal(midday, null);

  const workday = quietHoursDeferral(
    { enabled: true, start: "09:00", end: "17:00", tz: "UTC" },
    new Date("2026-06-15T10:15:00Z"),
  );
  assert.equal(workday?.toISOString(), "2026-06-15T17:00:00.000Z");

  const after = quietHoursDeferral(
    { enabled: true, start: "09:00", end: "17:00", tz: "UTC" },
    new Date("2026-06-15T18:00:00Z"),
  );
  assert.equal(after, null);

  const badZone = quietHoursDeferral(
    { enabled: true, start: "22:00", end: "07:00", tz: "Not/AZone" },
    new Date("2026-06-15T23:30:00Z"),
  );
  assert.equal(badZone?.toISOString(), "2026-06-16T07:00:00.000Z");
});
