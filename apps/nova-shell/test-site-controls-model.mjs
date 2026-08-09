import assert from "node:assert/strict";
import { performance } from "node:perf_hooks";
import {
  buildSiteControlsView,
  normalizeSiteDomain,
  normalizeSiteZoom,
  permissionValueFor,
  setSitePermissionState,
  setSiteShieldState,
  setSiteZoomState,
  stepSiteZoomState,
  toggleSiteShieldState,
} from "./src/site-controls-model.js";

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

test("domains normalize from shell tab URLs, full URLs, and invalid app pages", () => {
  assert.equal(normalizeSiteDomain({ url: "developer.mozilla.org/en-US/docs" }), "developer.mozilla.org");
  assert.equal(normalizeSiteDomain("https://Example.com/path?q=1"), "example.com");
  assert.equal(normalizeSiteDomain("nova://newtab"), null);
  assert.equal(normalizeSiteDomain(""), null);
});

test("permission updates canonicalize legacy UI keys without mutating other sites", () => {
  const initial = {
    "example.com": { Camera: "block", cam: "allow", location: "ask" },
    "other.test": { microphone: "block" },
  };
  const next = setSitePermissionState(initial, "https://example.com/account", "Camera", "allow");
  assert.equal(next["example.com"].camera, "allow");
  assert.equal(next["example.com"].Camera, undefined);
  assert.equal(next["example.com"].cam, undefined);
  assert.equal(next["example.com"].location, "ask");
  assert.equal(next["other.test"].microphone, "block");
  assert.equal(initial["example.com"].Camera, "block");
});

test("permission reads preserve old security pop aliases until rewritten", () => {
  const perms = {
    "example.com": { cam: "block", mic: "allow", Location: "ask" },
  };
  assert.equal(permissionValueFor(perms, "example.com", "camera"), "block");
  assert.equal(permissionValueFor(perms, "example.com", "Microphone"), "allow");
  assert.equal(permissionValueFor(perms, "example.com", "loc"), "ask");
  assert.equal(permissionValueFor(perms, "example.com", "notifications"), "block");
});

test("zoom changes clamp, round, and drop default zoom from persisted state", () => {
  assert.equal(normalizeSiteZoom(0.1), 0.5);
  assert.equal(normalizeSiteZoom(2.8), 2);
  assert.equal(normalizeSiteZoom(1.234), 1.23);
  assert.deepEqual(setSiteZoomState({}, "example.com", 1.2), { "example.com": 1.2 });
  assert.deepEqual(setSiteZoomState({ "example.com": 1.2 }, "example.com", 1), {});
  assert.deepEqual(stepSiteZoomState({ "example.com": 2 }, "example.com", "in"), { "example.com": 2 });
  assert.deepEqual(stepSiteZoomState({ "example.com": 0.5 }, "example.com", "out"), { "example.com": 0.5 });
});

test("shield states normalize and default storage stays sparse", () => {
  assert.deepEqual(setSiteShieldState({}, "example.com/path", "strict"), { "example.com": "strict" });
  assert.deepEqual(setSiteShieldState({ "example.com": "strict" }, "example.com", "standard"), {});
  assert.deepEqual(setSiteShieldState({}, "example.com", "unknown"), {});
  assert.deepEqual(toggleSiteShieldState({ "example.com": "off" }, "example.com"), {});
  assert.deepEqual(toggleSiteShieldState({}, "example.com"), { "example.com": "off" });
});

test("site controls view joins zoom, shield, boost, and canonical permissions", () => {
  const view = buildSiteControlsView({
    tab: { url: "https://example.com/work" },
    perms: { "example.com": { cam: "block", microphone: "allow" } },
    shieldSites: { "example.com": "strict" },
    zoomMap: { "example.com": 1.25 },
    boosts: { "example.com": true },
  });
  assert.equal(view.domain, "example.com");
  assert.equal(view.disabled, false);
  assert.equal(view.zoom.label, "125%");
  assert.equal(view.zoom.canDecrease, true);
  assert.equal(view.zoom.canIncrease, true);
  assert.equal(view.shield.level, "strict");
  assert.equal(view.boosted, true);
  assert.deepEqual(view.permissions.slice(0, 3).map((row) => [row.id, row.value]), [
    ["camera", "block"],
    ["microphone", "allow"],
    ["location", "block"],
  ]);
});

test("large per-site state maps build one active view within frame budget", () => {
  const entries = Array.from({ length: 5000 }, (_, index) => [`site-${index}.test`, {
    camera: index % 2 ? "allow" : "block",
    microphone: "ask",
  }]);
  const perms = Object.fromEntries(entries);
  const zoomMap = Object.fromEntries(entries.map(([domain], index) => [domain, 0.5 + ((index % 15) / 10)]));
  const { value: view, ms } = measure("buildSiteControlsView(5000 sites)", () => buildSiteControlsView({
    domain: "site-4321.test/docs",
    perms,
    zoomMap,
    shieldSites: { "site-4321.test": "off" },
  }), 5);
  assert.equal(view.domain, "site-4321.test");
  assert.equal(view.permissions.length, 5);
  assert.equal(view.shield.level, "off");
  return { ms };
});

const started = performance.now();
const results = [];
for (const item of tests) {
  const testStarted = performance.now();
  try {
    const extra = item.fn() || {};
    results.push({
      name: item.name,
      status: "passed",
      duration_ms: Number((performance.now() - testStarted).toFixed(3)),
      ...extra,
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

if (failed.length) process.exit(1);
