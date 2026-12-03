import assert from "node:assert/strict";
import test from "node:test";
import { formatDue, fromIsoDate, parseDueInput, quickDates, toIsoDate } from "./due-date";

const NOW = new Date(2026, 11, 3, 10, 0); // Thursday, Dec 3 2026 (local)

test("ISO round trip stays on the local day", () => {
  assert.equal(toIsoDate(fromIsoDate("2026-12-31")), "2026-12-31");
  assert.equal(toIsoDate(new Date(2027, 0, 5)), "2027-01-05");
});

test("quick dates from a Thursday", () => {
  const dates = quickDates(NOW);
  assert.equal(toIsoDate(dates.tomorrow), "2026-12-04");
  assert.equal(toIsoDate(dates.endOfWeek), "2026-12-04");
  assert.equal(toIsoDate(dates.inOneWeek), "2026-12-10");
});

test("parseDueInput understands keywords", () => {
  assert.equal(toIsoDate(parseDueInput("today", NOW)!), "2026-12-03");
  assert.equal(toIsoDate(parseDueInput("tomorrow", NOW)!), "2026-12-04");
  assert.equal(toIsoDate(parseDueInput("next week", NOW)!), "2026-12-10");
  assert.equal(toIsoDate(parseDueInput("next month", NOW)!), "2027-01-03");
  assert.equal(toIsoDate(parseDueInput("eow", NOW)!), "2026-12-04");
});

test("parseDueInput understands relative amounts and ISO dates", () => {
  assert.equal(toIsoDate(parseDueInput("7 days", NOW)!), "2026-12-10");
  assert.equal(toIsoDate(parseDueInput("in 2 weeks", NOW)!), "2026-12-17");
  assert.equal(toIsoDate(parseDueInput("24h", NOW)!), "2026-12-04");
  assert.equal(toIsoDate(parseDueInput("2027-02-09", NOW)!), "2027-02-09");
});

test("parseDueInput rejects empty and junk input", () => {
  assert.equal(parseDueInput("", NOW), null);
  assert.equal(parseDueInput("whenever", NOW), null);
});

test("formatDue adds the year only outside the current year", () => {
  const year = new Date().getFullYear();
  assert.match(formatDue(`${year}-03-05`), /^[A-Z][a-z]{2}, Mar 5$/);
  assert.match(formatDue(`${year + 1}-03-05`), new RegExp(`Mar 5, ${year + 1}$`));
  assert.equal(formatDue("not-a-date"), "");
});
