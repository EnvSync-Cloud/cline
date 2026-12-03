import assert from "node:assert/strict";
import test from "node:test";
import { cycleTitle, dateRange, dayNumber, dayOf, enumerateDays, initialsOf, isWeekend, pct, shortDay, statusLabel, toneFor, weekdayOf, weekdaysBetween } from "./cycle-utils";

test("day helpers use pure UTC string math", () => {
  assert.equal(dayOf("2026-12-03T18:30:00.000Z"), "2026-12-03");
  assert.equal(dayOf(null), null);
  assert.equal(dayNumber("1970-01-02"), 1);
  assert.equal(shortDay("2026-12-01"), "Dec 1");
  assert.equal(shortDay(undefined), "");
});

test("dateRange covers open-ended cycles", () => {
  assert.equal(dateRange("2026-11-30", "2026-12-13"), "Nov 30 – Dec 13");
  assert.equal(dateRange("2026-11-30", null), "From Nov 30");
  assert.equal(dateRange(null, "2026-12-13"), "Until Dec 13");
  assert.equal(dateRange(null, null), "No dates");
});

test("labels, titles and percentages", () => {
  assert.equal(statusLabel("active"), "Active");
  assert.equal(statusLabel("completed"), "Completed");
  assert.equal(statusLabel("anything"), "Upcoming");
  assert.equal(pct(1, 7), 14);
  assert.equal(pct(3, 0), 0);
  assert.equal(cycleTitle({ name: "  ", number: 4 }), "Cycle 4");
  assert.equal(cycleTitle({ name: "Polish", number: 4 }), "Polish");
  assert.equal(cycleTitle({ name: "", number: null }), "Cycle");
});

test("enumerateDays is inclusive and capped", () => {
  assert.deepEqual(enumerateDays("2026-12-30", "2027-01-02"), ["2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02"]);
  assert.equal(enumerateDays("2026-01-01", "2027-01-01", 10).length, 10);
  assert.deepEqual(enumerateDays("2026-12-05", "2026-12-01"), ["2026-12-05"]);
});

test("weekday math", () => {
  assert.equal(weekdayOf("2026-12-03"), 4);
  assert.equal(isWeekend("2026-12-05"), true);
  assert.equal(isWeekend("2026-12-07"), false);
  assert.equal(weekdaysBetween("2026-11-30", "2026-12-13"), 10);
});

test("avatar helpers are stable", () => {
  assert.equal(initialsOf("Maya Chen"), "MC");
  assert.equal(initialsOf("sofia.alvarez@demo.cline.app"), "SA");
  assert.equal(initialsOf(""), "?");
  assert.equal(toneFor("Maya"), toneFor("Maya"));
  assert.match(toneFor("x"), /^#[0-9a-f]{6}$/);
});
