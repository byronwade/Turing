import assert from "node:assert/strict";
import { performance } from "node:perf_hooks";
import {
  DEFAULT_SETTINGS_FLAGS,
  SETTINGS_FLAG_KEYS,
  buildSettingsRuntimeSummary,
  createSettingsFlags,
  filterSettingsNavigation,
  toggleSettingsFlag,
} from "./src/settings-model.js";

const tests = [];

function test(name, fn) {
  tests.push({ name, fn });
}

function measure(name, fn, limitMs) {
  const started = performance.now();
  const value = fn();
  const ms = performance.now() - started;
  assert.ok(ms <= limitMs, `${name} took ${ms.toFixed(3)}ms, expected <= ${limitMs}ms`);
  return { value, ms: Number(ms.toFixed(3)) };
}

test("settings defaults include every current switch as a boolean", () => {
  const required = [
    "a11yCalm",
    "a11yType",
    "adblock",
    "askDownload",
    "autofill",
    "autozen",
    "block3p",
    "bookmarksBar",
    "clearCookies",
    "devmode",
    "dnt",
    "energy",
    "fade",
    "fingerprint",
    "https",
    "hwaccel",
    "memSaver",
    "noHttpFill",
    "passwords",
    "paymentMethods",
    "preferPasskeys",
    "prefetch",
    "preload",
    "quic",
    "readOrder",
    "restoreSession",
    "safeBrowse",
    "sugg",
    "sync",
    "unlockFill",
  ];
  for (const key of required) {
    assert.equal(typeof DEFAULT_SETTINGS_FLAGS[key], "boolean", `${key} must have a boolean default`);
    assert.equal(SETTINGS_FLAG_KEYS.has(key), true, `${key} must be allowlisted`);
  }
  assert.equal(DEFAULT_SETTINGS_FLAGS.readOrder, false, "reading-order inspector must be opt-in");
});

test("settings creation normalizes known overrides and drops unknown state", () => {
  const flags = createSettingsFlags({ devmode: 1, https: 0, shellExec: true });
  assert.equal(flags.devmode, true);
  assert.equal(flags.https, false);
  assert.equal(Object.hasOwn(flags, "shellExec"), false);
});

test("settings toggle rejects unknown keys and reports explicit values", () => {
  const enabled = toggleSettingsFlag(DEFAULT_SETTINGS_FLAGS, "devmode", true);
  assert.equal(enabled.changed, true);
  assert.equal(enabled.value, true);
  assert.equal(enabled.flags.devmode, true);

  const unchanged = toggleSettingsFlag(enabled.flags, "devmode", true);
  assert.equal(unchanged.changed, false);
  assert.equal(unchanged.reason, "unchanged");

  const rejected = toggleSettingsFlag(enabled.flags, "shellExec");
  assert.equal(rejected.changed, false);
  assert.equal(rejected.reason, "unknown-setting");
  assert.equal(Object.hasOwn(rejected.flags, "shellExec"), false);
});

test("settings navigation filtering preserves group shape and removes empty groups", () => {
  const groups = [
    { g: "", items: [["general", "General", "settings"], ["appearance", "Appearance", "palette"]] },
    { g: "System", items: [["developer", "Developer", "terminal"], ["performance", "Performance", "gauge"]] },
    { g: "You", items: [["search", "Search engine", "search"]] },
  ];
  const filtered = filterSettingsNavigation(groups, "dev");
  assert.equal(filtered.length, 1);
  assert.equal(filtered[0].g, "System");
  assert.deepEqual(filtered[0].items.map((item) => item[0]), ["developer"]);
  assert.equal(filterSettingsNavigation(groups, "missing").length, 0);
});

test("settings runtime summary exposes live data and default posture", () => {
  const shellData = {
    updated: "2026-07-22T15:00:00Z",
    developer: {
      test_results: {
        summary: { total: 12, passed: 12, failed: 0 },
      },
    },
  };
  const summary = buildSettingsRuntimeSummary(
    createSettingsFlags({ devmode: true }),
    shellData,
    { dataReloadStatus: "ok" },
  );
  assert.equal(summary.developerEnabled, true);
  assert.equal(summary.liveDataStatus, "ok");
  assert.equal(summary.dataUpdated, "2026-07-22T15:00:00Z");
  assert.equal(summary.latestTestText, "12/12 passed");
  assert.equal(summary.securityDefaultsEnabled, true);
  assert.equal(summary.performanceDefaultsEnabled, true);
});

test("large settings nav filtering stays bounded for future settings growth", () => {
  const groups = Array.from({ length: 100 }, (_, groupIndex) => ({
    g: `Group ${groupIndex}`,
    items: Array.from({ length: 100 }, (_, itemIndex) => [
      `setting-${groupIndex}-${itemIndex}`,
      itemIndex % 17 === 0 ? `Developer flag ${groupIndex}-${itemIndex}` : `Regular flag ${groupIndex}-${itemIndex}`,
      "icon",
    ]),
  }));
  const { value: filtered, ms } = measure("filterSettingsNavigation(10000)", () => filterSettingsNavigation(groups, "developer"), 8);
  assert.ok(filtered.length > 0);
  assert.ok(filtered.every((group) => group.items.every((item) => item[1].toLowerCase().includes("developer"))));
  return { filter_ms: ms };
});

const started = performance.now();
const results = [];
for (const item of tests) {
  const testStarted = performance.now();
  try {
    const detail = item.fn() || {};
    results.push({
      name: item.name,
      status: "passed",
      duration_ms: Number((performance.now() - testStarted).toFixed(3)),
      ...detail,
    });
  } catch (error) {
    results.push({
      name: item.name,
      status: "failed",
      duration_ms: Number((performance.now() - testStarted).toFixed(3)),
      error: error.stack || error.message || String(error),
    });
  }
}

const failed = results.filter((result) => result.status === "failed");
console.log(JSON.stringify({
  total: results.length,
  passed: results.length - failed.length,
  failed: failed.length,
  duration_ms: Number((performance.now() - started).toFixed(3)),
  results,
}, null, 2));

if (failed.length > 0) process.exit(1);
