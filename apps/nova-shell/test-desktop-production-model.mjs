import assert from "node:assert/strict";
import { performance } from "node:perf_hooks";
import {
  summarizeProductionReadiness,
  validateProductionReleaseSnapshot,
} from "./src/desktop-production-model.js";

const tests = [];
const sha = "A".repeat(64);

function test(name, fn) {
  tests.push({ name, fn });
}

function validSnapshot(platform = "windows", overrides = {}) {
  const windows = platform === "windows";
  return {
    platform,
    profile: "release",
    packageReport: {
      installReady: true,
      profile: "release",
      sourceSha256: sha,
    },
    updateManifest: {
      valid: true,
      packageCount: 1,
      channel: "stable",
      sourceSha256: sha,
    },
    installer: {
      kind: windows ? "msix" : "dmg",
      sha256: sha,
      size_bytes: 10_000_000,
    },
    signing: windows ? {
      signed: true,
      verification_status: "valid",
      certificate_thumbprint: "B".repeat(40),
      publisher: "CN=Nova Browser",
      timestamp_url: "https://timestamp.example.com",
    } : {
      signed: true,
      hardened_runtime: true,
      notarized: true,
      stapled: true,
      gatekeeper_status: "accepted",
      team_id: "TEAMID1234",
    },
    runtimeSmoke: {
      platform,
      profile: "release",
      opened: true,
      styled_early_paint: true,
      early_paint: {
        distinctContentColors: 50,
        contentContrast: 231.07,
        contentDarkShare: 0,
        contentLightShare: 0.9807,
      },
      real_page_painted: true,
      navigation_ok: true,
      excess_processes: 0,
      shell_ready_ms: 24,
      browser_attach_ms: 4.5,
    },
    ...overrides,
  };
}

test("Windows production readiness requires release package, stable updates, installer, signing, and smoke proof", () => {
  const report = validateProductionReleaseSnapshot(validSnapshot("windows"));
  assert.equal(report.productionReady, true);
  assert.equal(report.issueCount, 0);
});

test("macOS production readiness requires Developer ID signing, notarization, stapling, and Gatekeeper acceptance", () => {
  const report = validateProductionReleaseSnapshot(validSnapshot("macos"));
  assert.equal(report.productionReady, true);
  assert.equal(report.issueCount, 0);
});

test("debug packages and unsigned artifacts are blocked from production", () => {
  const report = validateProductionReleaseSnapshot(validSnapshot("windows", {
    profile: "debug",
    packageReport: { installReady: true, profile: "debug", sourceSha256: sha },
    updateManifest: { valid: true, packageCount: 1, channel: "dev", sourceSha256: sha },
    signing: {
      signed: false,
      verification_status: "missing",
      certificate_thumbprint: "",
      publisher: "",
      timestamp_url: "http://timestamp.example.com",
    },
  }));
  assert.equal(report.productionReady, false);
  assert.ok(report.issues.includes("production profile must be release"));
  assert.ok(report.issues.includes("desktop package report must be release profile"));
  assert.ok(report.issues.includes("production update channel must be stable"));
  assert.ok(report.issues.includes("windows artifact must be signed"));
  assert.ok(report.issues.includes("windows timestamp URL must be https"));
});

test("runtime smoke must prove performance, page paint, navigation, and process cleanup", () => {
  const report = validateProductionReleaseSnapshot(validSnapshot("macos", {
    runtimeSmoke: {
      platform: "macos",
      profile: "release",
      opened: true,
      styled_early_paint: false,
      early_paint: {
        distinctContentColors: 1,
        contentContrast: 0,
        contentDarkShare: 1,
        contentLightShare: 0,
      },
      real_page_painted: false,
      navigation_ok: false,
      excess_processes: 2,
      shell_ready_ms: 31,
      browser_attach_ms: 11,
    },
  }));
  assert.equal(report.productionReady, false);
  assert.ok(report.issues.includes("runtime smoke must prove styled early paint"));
  assert.ok(report.issues.includes("runtime smoke early paint metrics must reject blank black or unstyled content"));
  assert.ok(report.issues.includes("runtime smoke must paint a real page"));
  assert.ok(report.issues.includes("runtime smoke must prove navigation"));
  assert.ok(report.issues.includes("runtime smoke must leave no excess browser processes"));
  assert.ok(report.issues.includes("runtime shell ready must stay <= 30ms"));
  assert.ok(report.issues.includes("runtime browser attach must stay <= 10ms"));
});

test("missing runtime timing evidence is blocked instead of treated as zero milliseconds", () => {
  const report = validateProductionReleaseSnapshot(validSnapshot("windows", {
    runtimeSmoke: {
      platform: "windows",
      profile: "release",
      opened: true,
      styled_early_paint: true,
      early_paint: {
        distinctContentColors: 50,
        contentContrast: 231.07,
        contentDarkShare: 0,
        contentLightShare: 0.9807,
      },
      real_page_painted: true,
      navigation_ok: true,
      excess_processes: 0,
      shell_ready_ms: null,
      browser_attach_ms: undefined,
    },
  }));
  assert.equal(report.productionReady, false);
  assert.ok(report.issues.includes("runtime shell ready must stay <= 30ms"));
  assert.ok(report.issues.includes("runtime browser attach must stay <= 10ms"));
});

test("production readiness summaries stay bounded for release dashboards", () => {
  const snapshots = [];
  for (let index = 0; index < 10000; index += 1) {
    snapshots.push(validSnapshot(index % 2 === 0 ? "windows" : "macos"));
  }
  const started = performance.now();
  const summary = summarizeProductionReadiness(snapshots);
  const ms = performance.now() - started;
  assert.equal(summary.total, 10000);
  assert.equal(summary.ready, 10000);
  assert.equal(summary.blocked, 0);
  assert.ok(ms <= 90, `production readiness summary took ${ms.toFixed(3)}ms`);
  return { ms: Number(ms.toFixed(3)) };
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
