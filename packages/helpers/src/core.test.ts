import assert from "node:assert/strict";
import test from "node:test";
import { extractIssueKeys } from "./branch-link.js";
import { addCalendarDays } from "./cycles.js";
import { constantTimeEqual, generateApiKey, generateSessionToken, hashToken, pkceS256, verifyHmacSha256, hmacSha256Hex, verifyPkceS256 } from "./crypto.js";
import { formatDisplayName } from "./display-name.js";
import { emailAllowed, normalizeDomain } from "./domain.js";
import { convertEmoticons } from "./emoticons.js";
import { pointsForEstimate } from "./estimates.js";
import { generateKeyBetween } from "./fractional-index.js";
import { matchSendKey, sendKeyHint } from "./keyboard.js";
import { decodeCursor, encodeCursor, pageItems } from "./pagination.js";
import { relationView, wouldBlockCycle, wouldParentCycle } from "./relations.js";
import { agentPatchError, allowsScope, assertRedirectUris, isTerminalState, mentionedAppIds, parseScopeParam, redirectUriAllowed } from "./scopes.js";
import { suggestTeamKey } from "./team-tree.js";
import { formatDuration, parseDuration } from "./time.js";
import { signClineWebhook, verifyClineWebhook } from "./webhook-sign.js";
import { weekStart } from "./week.js";

test("parseDuration accepts minutes, clock and unit forms", () => {
  assert.equal(parseDuration("90"), 5400);
  assert.equal(parseDuration("1:30"), 5400);
  assert.equal(parseDuration("1h 30m"), 5400);
  assert.equal(parseDuration("2 hours"), 7200);
  assert.equal(parseDuration("45s"), 45);
  assert.equal(parseDuration("1.5h"), 5400);
});

test("parseDuration rejects junk", () => {
  assert.equal(parseDuration(""), null);
  assert.equal(parseDuration("   "), null);
  assert.equal(parseDuration("soon"), null);
  assert.equal(parseDuration("1:75"), null);
});

test("formatDuration rounds and picks units", () => {
  assert.equal(formatDuration(5400), "1h 30m");
  assert.equal(formatDuration(3600), "1h");
  assert.equal(formatDuration(120), "2m");
  assert.equal(formatDuration(42), "42s");
  assert.equal(formatDuration(-5), "0s");
});

test("normalizeDomain and emailAllowed", () => {
  assert.equal(normalizeDomain("  @Example.COM. "), "example.com");
  assert.equal(emailAllowed("a@example.com", []), true);
  assert.equal(emailAllowed("A@Example.com", ["@example.com"]), true);
  assert.equal(emailAllowed("a@sub.example.com", ["example.com"]), false);
  assert.equal(emailAllowed("no-at-sign", ["example.com"]), false);
});

test("cursor round-trips and rejects garbage", () => {
  const cursor = { t: "2026-12-03T00:00:00.000Z", id: "abc" };
  assert.deepEqual(decodeCursor(encodeCursor(cursor)), cursor);
  assert.equal(decodeCursor("not-base64-json"), null);
  assert.equal(decodeCursor(Buffer.from(JSON.stringify({ t: "", id: "x" })).toString("base64url")), null);
});

test("pageItems pages newest first with a stable cursor", () => {
  const rows = Array.from({ length: 5 }, (_, index) => ({ id: `id${index}`, createdAt: `2026-12-0${index + 1}T00:00:00.000Z` }));
  const first = pageItems(rows, 2, null);
  assert.deepEqual(first.data.map((row) => row.id), ["id4", "id3"]);
  assert.ok(first.nextCursor);
  const second = pageItems(rows, 2, first.nextCursor);
  assert.deepEqual(second.data.map((row) => row.id), ["id2", "id1"]);
  const third = pageItems(rows, 2, second.nextCursor);
  assert.deepEqual(third.data.map((row) => row.id), ["id0"]);
  assert.equal(third.nextCursor, null);
  assert.throws(() => pageItems(rows, 2, encodeCursor({ t: "x", id: "missing" })), /Invalid cursor/);
});

test("pageItems clamps the limit to 1..100", () => {
  const rows = Array.from({ length: 150 }, (_, index) => ({ id: `id${String(index).padStart(3, "0")}`, createdAt: "2026-12-01T00:00:00.000Z" }));
  assert.equal(pageItems(rows, 0, null).data.length, 1);
  assert.equal(pageItems(rows, 500, null).data.length, 100);
});

test("relation helpers detect cycles", () => {
  assert.equal(relationView("related", "in"), "related");
  assert.equal(relationView("blocks", "out"), "blocks");
  assert.equal(relationView("blocks", "in"), "blocked_by");
  assert.equal(relationView("duplicate", "out"), "duplicate");
  assert.equal(relationView("duplicate", "in"), "duplicated_by");
  const edges = [{ from: "a", to: "b" }, { from: "b", to: "c" }];
  assert.equal(wouldBlockCycle(edges, "c", "a"), true);
  assert.equal(wouldBlockCycle(edges, "a", "c"), false);
  assert.equal(wouldBlockCycle(edges, "a", "a"), true);
  const parents = new Map<string, string | null>([["b", "a"], ["c", "b"]]);
  assert.equal(wouldParentCycle(parents, "a", "c"), true);
  assert.equal(wouldParentCycle(parents, "d", "c"), false);
  assert.equal(wouldParentCycle(parents, "a", null), false);
});

test("formatDisplayName honours the display mode", () => {
  assert.equal(formatDisplayName({ name: "Maya Chen", email: "maya@x.dev" }, "full"), "Maya Chen");
  assert.equal(formatDisplayName({ name: "Maya Chen", email: "maya@x.dev" }, "first"), "Maya");
  assert.equal(formatDisplayName({ name: null, email: "sofia@x.dev" }, "first"), "sofia");
  assert.equal(formatDisplayName({ name: " ", email: "" }, "full"), "Unknown");
});

test("pointsForEstimate rounds finite values", () => {
  assert.equal(pointsForEstimate(2.6), 3);
  assert.equal(pointsForEstimate(null), null);
  assert.equal(pointsForEstimate(Number.NaN), null);
});

test("weekStart respects the first day of the week", () => {
  const thursday = new Date(2026, 11, 3, 15, 30);
  assert.equal(weekStart(thursday, 1).getDate(), 30);
  assert.equal(weekStart(thursday, 0).getDate(), 29);
  assert.equal(weekStart(thursday, 6).getDate(), 28);
  assert.equal(weekStart(thursday, 1).getHours(), 0);
});

test("addCalendarDays crosses month and year boundaries", () => {
  assert.equal(addCalendarDays("2026-12-30", 3), "2027-01-02");
  assert.equal(addCalendarDays("2028-02-28", 1), "2028-02-29");
  assert.equal(addCalendarDays("2026-03-01", -1), "2026-02-28");
});

test("extractIssueKeys finds known team keys once", () => {
  const keys = extractIssueKeys("cln-12-fix-login and ENG-4, also CLN-12 and XYZ-9", ["CLN", "ENG"]);
  assert.deepEqual(keys.map((key) => key.raw), ["CLN-12", "ENG-4"]);
  assert.deepEqual(extractIssueKeys(null, ["CLN"]), []);
  assert.deepEqual(extractIssueKeys("CLN-0", ["CLN"]), []);
});

test("generateKeyBetween keeps lexical order", () => {
  const a = generateKeyBetween(null, null);
  const b = generateKeyBetween(a, null);
  const mid = generateKeyBetween(a, b);
  const first = generateKeyBetween(null, a);
  assert.ok(first < a && a < mid && mid < b);
});

test("send key matching follows the preference", () => {
  const base = { key: "Enter", shiftKey: false, metaKey: false, ctrlKey: false, altKey: false };
  assert.equal(matchSendKey(base, "enter"), true);
  assert.equal(matchSendKey({ ...base, shiftKey: true }, "enter"), false);
  assert.equal(matchSendKey({ ...base, shiftKey: true }, "shift_enter"), true);
  assert.equal(matchSendKey({ ...base, metaKey: true }, "cmd_enter"), true);
  assert.equal(matchSendKey({ ...base, ctrlKey: true }, "cmd_enter"), true);
  assert.equal(matchSendKey({ ...base, isComposing: true }, "enter"), false);
  assert.equal(matchSendKey({ ...base, key: "a" }, "enter"), false);
  assert.match(sendKeyHint("cmd_enter"), /Enter to send/);
});

test("token hashing and constant-time comparison", () => {
  assert.equal(hashToken("abc"), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  assert.equal(constantTimeEqual("same", "same"), true);
  assert.equal(constantTimeEqual("same", "diff"), false);
  assert.notEqual(generateSessionToken(), generateSessionToken());
  const key = generateApiKey();
  assert.ok(key.token.startsWith("cln_pat_"));
  assert.equal(hashToken(key.token), key.hash);
});

test("HMAC verification accepts sha256= prefixes", () => {
  const mac = hmacSha256Hex("payload", "secret");
  assert.equal(verifyHmacSha256("payload", mac, "secret"), true);
  assert.equal(verifyHmacSha256("payload", `sha256=${mac}`, "secret"), true);
  assert.equal(verifyHmacSha256("payload", mac, "other"), false);
  assert.equal(verifyHmacSha256("payload", null, "secret"), false);
});

test("PKCE S256 matches RFC 7636 appendix B", () => {
  const verifier = "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk";
  assert.equal(pkceS256(verifier), "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM");
  assert.equal(verifyPkceS256(verifier, "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM"), true);
  assert.equal(verifyPkceS256("short", "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM"), false);
});

test("Cline webhook signatures verify within tolerance", () => {
  const header = signClineWebhook("whsec", '{"ok":true}', 1_000);
  assert.equal(verifyClineWebhook("whsec", header, '{"ok":true}', 300, 1_100), true);
  assert.equal(verifyClineWebhook("whsec", header, '{"ok":false}', 300, 1_100), false);
  assert.equal(verifyClineWebhook("whsec", header, '{"ok":true}', 300, 2_000), false);
  assert.equal(verifyClineWebhook("other", header, '{"ok":true}', 300, 1_100), false);
  assert.equal(verifyClineWebhook("whsec", "garbage", '{"ok":true}'), false);
});

test("scope checks", () => {
  assert.equal(allowsScope(null, "admin"), true);
  assert.equal(allowsScope(["read"], "read"), true);
  assert.equal(allowsScope(["read"], "write"), false);
  assert.equal(allowsScope(["write"], "issues:create"), true);
  assert.equal(allowsScope(["write"], "comments:create"), true);
  assert.equal(allowsScope(["write"], "admin"), false);
  assert.equal(allowsScope(["admin"], "write"), true);
  assert.deepEqual(parseScopeParam("read  write,read"), ["read", "write"]);
  assert.deepEqual(parseScopeParam(null), []);
});

test("redirect URIs must be absolute https or localhost http", () => {
  assert.deepEqual(assertRedirectUris(["https://a.dev/cb", "https://a.dev/cb", "http://localhost:3000/cb"]), ["https://a.dev/cb", "http://localhost:3000/cb"]);
  assert.throws(() => assertRedirectUris([]), /between 1 and 10/);
  assert.throws(() => assertRedirectUris(["http://evil.dev/cb"]), /https/);
  assert.throws(() => assertRedirectUris(["https://a.dev/cb#frag"]), /fragment/);
  assert.throws(() => assertRedirectUris(["https://user:pw@a.dev/cb"]), /user info/);
  assert.throws(() => assertRedirectUris(["/relative"]), /absolute/);
  assert.equal(redirectUriAllowed(["https://a.dev/cb"], "https://a.dev/cb"), true);
  assert.equal(redirectUriAllowed(["https://a.dev/cb"], "https://a.dev/cb/"), false);
});

test("agents may only move issues to non-terminal states", () => {
  assert.equal(isTerminalState(" Done "), true);
  assert.equal(isTerminalState("In Progress"), false);
  assert.equal(agentPatchError(["write"], {}), "Nothing to update.");
  assert.equal(agentPatchError(["write"], { title: "x" }), "Agents cannot change that field.");
  assert.equal(agentPatchError(["write"], { state: "Done" }), "Agents cannot complete or cancel an issue.");
  assert.equal(agentPatchError(["read"], { state: "In Progress" }), "This token cannot change issue state.");
  assert.equal(agentPatchError(["write"], { state: "In Progress" }), null);
});

test("mentionedAppIds prefers the longest app name", () => {
  const apps = [{ id: "1", name: "Bot" }, { id: "2", name: "Bot Pro" }, { id: "3", name: "Other" }];
  assert.deepEqual(mentionedAppIds("ping @Bot Pro, thanks", apps).sort(), ["2"]);
  assert.deepEqual(mentionedAppIds("hey @bot.", apps), ["1"]);
  assert.deepEqual(mentionedAppIds("email@Bot", apps), []);
});

test("suggestTeamKey derives an upper-case key", () => {
  assert.equal(suggestTeamKey("Platform Engineering"), "PLAT");
  assert.equal(suggestTeamKey("a"), "TM");
});

test("convertEmoticons skips code spans", () => {
  assert.equal(convertEmoticons("nice :)"), "nice 🙂");
  assert.equal(convertEmoticons("`:)`"), "`:)`");
});
