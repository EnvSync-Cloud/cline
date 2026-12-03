import assert from "node:assert/strict";
import test from "node:test";
import { resolveIntegrationLogo } from "./integration-marks";

const SLUGS = [
  "github",
  "gitlab",
  "notion",
  "figma",
  "google_sheets",
  "google-sheets",
  "sentry",
  "dash0",
  "warp",
  "cursor-mcp",
  "datadog",
  "incident-io",
  "sumo-logic",
  "betterstack",
  "posthog",
  "jam",
  "loom",
  "zendesk",
  "triggerdev",
  "discord",
  "airtable",
  "vanta",
  "drata",
  "coderabbit",
  "mcp",
  "opentelemetry",
  "slack",
  "google_calendar",
  "google-calendar",
];

test("every integration slug has a logo", () => {
  for (const slug of SLUGS) {
    assert.ok(resolveIntegrationLogo(slug), slug);
  }
});

test("an unknown provider has no mark", () => {
  assert.equal(resolveIntegrationLogo("not-a-provider"), null);
});

test("tile colors stay readable", () => {
  const github = resolveIntegrationLogo("github");
  assert.equal(github?.kind, "mono");
  if (github?.kind === "mono") {
    assert.equal(github.bg, "#F4F4F5");
    assert.equal(github.fg, "#161616");
  }
  const discord = resolveIntegrationLogo("discord");
  assert.equal(discord?.kind, "mono");
  if (discord?.kind === "mono") {
    assert.equal(discord.bg.toLowerCase(), "#5865f2");
    assert.equal(discord.fg, "#FFFFFF");
  }
  const sumo = resolveIntegrationLogo("sumo-logic");
  assert.equal(sumo?.kind, "mono");
  if (sumo?.kind === "mono") {
    assert.equal(sumo.bg, "#F4F4F5");
    assert.equal(sumo.fg.toLowerCase(), "#000099");
    assert.equal(sumo.wide, true);
  }
  assert.equal(resolveIntegrationLogo("jam")?.kind, "custom");
  assert.equal(resolveIntegrationLogo("slack")?.kind, "custom");
});
