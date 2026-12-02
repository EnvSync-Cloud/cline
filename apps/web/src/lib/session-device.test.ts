import assert from "node:assert/strict";
import test from "node:test";
import { deviceLabel, parseBrowser, parseOs, sessionDeviceFrom, sessionDeviceTitle } from "./session-device";

const UA = {
  chromeMac:
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  firefoxMac:
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:133.0) Gecko/20100101 Firefox/133.0",
  safariMac:
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1.1 Safari/605.1.15",
  edgeWindows:
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0",
  braveMac:
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Brave/1.73.91",
  arcMac:
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Arc/1.70.0",
  operaMac:
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 OPR/114.0.0.0",
  mobileSafari:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1",
  chromeIos:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1",
  chromeAndroid:
    "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.6778.135 Mobile Safari/537.36",
  firefoxIos:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) FxiOS/133.0 Mobile/15E148 Safari/605.1.15",
  edgeAndroid:
    "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36 EdgA/131.0.0.0",
  edgeIos:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) EdgiOS/131.0.0.0 Mobile/15E148 Safari/605.1.15",
  firefoxLinux:
    "Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0",
  chromeOS:
    "Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  curl: "curl/8.7.1",
};

test("identifies common desktop browsers and operating systems", () => {
  assert.equal(deviceLabel(UA.chromeMac), "Chrome on macOS");
  assert.equal(deviceLabel(UA.firefoxMac), "Firefox on macOS");
  assert.equal(deviceLabel(UA.safariMac), "Safari on macOS");
  assert.equal(deviceLabel(UA.edgeWindows), "Edge on Windows");
  assert.equal(deviceLabel(UA.braveMac), "Brave on macOS");
  assert.equal(deviceLabel(UA.arcMac), "Arc on macOS");
  assert.equal(deviceLabel(UA.operaMac), "Opera on macOS");
  assert.equal(deviceLabel(UA.firefoxLinux), "Firefox on Linux");
  assert.equal(deviceLabel(UA.chromeOS), "Chrome on Chrome OS");
});

test("identifies mobile browsers without mistaking them for desktop Safari or Linux", () => {
  assert.equal(deviceLabel(UA.mobileSafari), "Safari on iOS");
  assert.equal(deviceLabel(UA.chromeIos), "Chrome on iOS");
  assert.equal(deviceLabel(UA.chromeAndroid), "Chrome on Android");
  assert.equal(deviceLabel(UA.firefoxIos), "Firefox on iOS");
  assert.equal(deviceLabel(UA.edgeAndroid), "Edge on Android");
  assert.equal(deviceLabel(UA.edgeIos), "Edge on iOS");
  assert.equal(parseOs(UA.chromeAndroid), "Android");
  assert.notEqual(parseOs(UA.chromeAndroid), "Linux");
  assert.notEqual(parseBrowser(UA.chromeMac), "Safari");
});

test("falls back cleanly for missing or unknown user agents", () => {
  assert.equal(deviceLabel(""), "Unknown browser");
  assert.equal(deviceLabel("   "), "Unknown browser");
  assert.equal(deviceLabel(UA.curl), "Browser");
  assert.equal(parseBrowser(UA.curl), null);
  assert.equal(parseOs(UA.curl), null);
});

test("sessionDeviceTitle prefers a live user-agent parse over a stale stored label", () => {
  assert.equal(sessionDeviceTitle({ userAgent: UA.chromeMac, deviceLabel: "Browser on Mac" }), "Chrome on macOS");
  assert.equal(sessionDeviceTitle({ userAgent: null, deviceLabel: "Firefox on macOS" }), "Firefox on macOS");
  assert.equal(sessionDeviceTitle({ userAgent: null, deviceLabel: "Browser" }), "Unknown browser");
  assert.equal(sessionDeviceTitle({ userAgent: null, deviceLabel: null }), "Unknown browser");
});

test("sessionDeviceFrom reads user-agent and forwarded IP headers", () => {
  const headers = new Map([
    ["user-agent", UA.chromeMac],
    ["x-forwarded-for", " 203.0.113.10, 10.0.0.1"],
  ]);
  const device = sessionDeviceFrom({ get: (name) => headers.get(name) ?? null });
  assert.equal(device.userAgent, UA.chromeMac);
  assert.equal(device.ip, "203.0.113.10");
  assert.equal(device.deviceLabel, "Chrome on macOS");

  const empty = sessionDeviceFrom({ get: () => null });
  assert.equal(empty.userAgent, null);
  assert.equal(empty.ip, null);
  assert.equal(empty.deviceLabel, null);
});
