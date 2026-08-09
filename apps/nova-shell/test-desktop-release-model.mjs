import assert from "node:assert/strict";
import { performance } from "node:perf_hooks";
import {
  REQUIRED_SHELL_FILES,
  launchCommandForPackage,
  validateDesktopPackageSnapshot,
} from "./src/desktop-release-model.js";

const tests = [];
const current = "A".repeat(64);

function test(name, fn) {
  tests.push({ name, fn });
}

function validSnapshot(overrides = {}) {
  const binary = "C:/Nova/turing-nova.exe";
  const shell = "C:/Nova/shell";
  return {
    manifest: {
      schema_version: 1,
      platform: "windows",
      profile: "debug",
      strategy: "local",
      binary,
      shell_assets: shell,
      ...overrides.manifest,
    },
    packageFiles: [binary, "C:/Nova/build-manifest.json", ...REQUIRED_SHELL_FILES.map((file) => `${shell}/${file}`)],
    packageFileSizes: { [binary]: 1024 },
    shellFiles: REQUIRED_SHELL_FILES,
    shellFileSizes: Object.fromEntries(REQUIRED_SHELL_FILES.map((file) => [file, 100])),
    buildMetadata: {
      source_sha256: current,
      design_tokens: { source_sha256: current },
      ...overrides.buildMetadata,
    },
    testResults: {
      summary: { total: 40, passed: 40, failed: 0, skipped: 0 },
      source_freshness: { current: 40, stale: 0, unknown: 0 },
      ...overrides.testResults,
    },
    ...overrides,
  };
}

test("packaged desktop snapshot validates binary, shell assets, source, tests, and launch command", () => {
  const report = validateDesktopPackageSnapshot(validSnapshot(), { expectedSourceSha256: current });
  assert.equal(report.installReady, true);
  assert.equal(report.issues.length, 0);
  assert.deepEqual(report.launchCommand, ["C:/Nova/turing-nova.exe", "--no-build", "--shell-dir=C:/Nova/shell"]);
  assert.equal(report.shellFilesPresent, REQUIRED_SHELL_FILES.length);
});

test("packaged desktop snapshot accepts package-relative manifest paths from CI artifacts", () => {
  const report = validateDesktopPackageSnapshot(validSnapshot({
    manifest: {
      schema_version: 1,
      platform: "windows",
      binary: "dist-desktop/windows/release/turing-nova.exe",
      shell_assets: "dist-desktop/windows/release/shell",
      profile: "release",
      strategy: "github-actions-windows-runner",
    },
    packageFiles: [
      "dist-desktop/windows/release/turing-nova.exe",
      "dist-desktop/windows/release/build-manifest.json",
      ...REQUIRED_SHELL_FILES.map((file) => `dist-desktop/windows/release/shell/${file}`),
    ],
    packageFileSizes: { "dist-desktop/windows/release/turing-nova.exe": 2048 },
  }), { expectedSourceSha256: current });
  assert.equal(report.installReady, true);
  assert.equal(report.issues.length, 0);
});

test("packaged desktop snapshot fails stale shell source and stale test report", () => {
  const report = validateDesktopPackageSnapshot(validSnapshot({
    buildMetadata: { source_sha256: "B".repeat(64), design_tokens: { source_sha256: "B".repeat(64) } },
    testResults: { summary: { total: 40, passed: 39, failed: 1, skipped: 0 }, source_freshness: { current: 39 } },
  }), { expectedSourceSha256: current });
  assert.equal(report.installReady, false);
  assert.ok(report.issues.includes("packaged shell source_sha256 is stale"));
  assert.ok(report.issues.includes("packaged test report is not fully current-source"));
  assert.ok(report.issues.includes("packaged test report contains failed or skipped rows"));
});

test("packaged desktop snapshot fails missing assets and empty binary", () => {
  const snapshot = validSnapshot({
    packageFiles: ["C:/Nova/turing-nova.exe"],
    packageFileSizes: { "C:/Nova/turing-nova.exe": 0 },
    shellFiles: ["index.html"],
    shellFileSizes: { "index.html": 100 },
  });
  const report = validateDesktopPackageSnapshot(snapshot, { expectedSourceSha256: current });
  assert.equal(report.installReady, false);
  assert.ok(report.issues.includes("packaged binary is empty"));
  assert.ok(report.issues.includes("shell asset missing: nova-shell.js"));
});

test("release validation stays cheap for developer settings panels", () => {
  const started = performance.now();
  let ready = 0;
  for (let index = 0; index < 10000; index += 1) {
    const report = validateDesktopPackageSnapshot(validSnapshot(), { expectedSourceSha256: current });
    if (report.installReady) ready += 1;
  }
  const ms = performance.now() - started;
  assert.equal(ready, 10000);
  assert.ok(ms <= 90, `release validation took ${ms.toFixed(3)}ms`);
  return { ms: Number(ms.toFixed(3)) };
});

test("launch command is unavailable until binary and shell paths are present", () => {
  assert.deepEqual(launchCommandForPackage({}), []);
  assert.deepEqual(launchCommandForPackage({ binary: "app.exe" }), []);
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
