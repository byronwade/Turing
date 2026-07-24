import assert from "node:assert/strict";
import { performance } from "node:perf_hooks";
import {
  UPDATE_APP_ID,
  UPDATE_DECISIONS,
  compareVersions,
  decideUpdate,
  validateUpdateManifest,
} from "./src/desktop-update-model.js";

const tests = [];
const source = "A".repeat(64);
const packageHash = "B".repeat(64);

function test(name, fn) {
  tests.push({ name, fn });
}

function manifest(overrides = {}) {
  return {
    schema_version: 1,
    app_id: UPDATE_APP_ID,
    version: "0.2.0",
    channel: "dev",
    generated_at: "2026-07-23T00:00:00.000Z",
    source_sha256: source,
    packages: [{
      platform: "windows",
      profile: "debug",
      path: "dist-desktop/windows/debug",
      package_sha256: packageHash,
      size_bytes: 123456,
      source_sha256: source,
    }],
    ...overrides,
  };
}

test("semver comparison drives upgrade, current, and downgrade decisions", () => {
  assert.equal(compareVersions("0.2.0", "0.1.9"), 1);
  assert.equal(compareVersions("0.2.0", "0.2.0"), 0);
  assert.equal(compareVersions("0.1.9", "0.2.0"), -1);
  assert.equal(compareVersions("bad", "0.2.0"), null);
});

test("valid update manifest applies only to matching platform profile and channel", () => {
  const update = manifest();
  assert.equal(validateUpdateManifest(update).valid, true);
  assert.equal(decideUpdate(update, {
    platform: "windows",
    profile: "debug",
    version: "0.1.0",
    channel: "dev",
  }).decision, UPDATE_DECISIONS.APPLY);
  assert.equal(decideUpdate(update, {
    platform: "windows",
    profile: "debug",
    version: "0.2.0",
    channel: "dev",
  }).decision, UPDATE_DECISIONS.CURRENT);
  assert.equal(decideUpdate(update, {
    platform: "windows",
    profile: "debug",
    version: "0.3.0",
    channel: "dev",
  }).decision, UPDATE_DECISIONS.DOWNGRADE);
  assert.equal(decideUpdate(update, {
    platform: "macos",
    profile: "debug",
    version: "0.1.0",
    channel: "dev",
  }).decision, UPDATE_DECISIONS.PLATFORM_MISMATCH);
});

test("tampered or incomplete manifests are invalid before runtime decisions", () => {
  const wrongApp = validateUpdateManifest(manifest({ app_id: "turing-nova" }));
  assert.equal(wrongApp.valid, false);
  assert.ok(wrongApp.issues.includes(`app_id must be ${UPDATE_APP_ID}`));
  const invalidHash = validateUpdateManifest(manifest({ source_sha256: "bad" }));
  assert.equal(invalidHash.valid, false);
  assert.ok(invalidHash.issues.includes("source_sha256 is required"));
  const mismatchedPackage = validateUpdateManifest(manifest({
    packages: [{
      platform: "windows",
      profile: "debug",
      path: "dist-desktop/windows/debug",
      package_sha256: packageHash,
      size_bytes: 1,
      source_sha256: "C".repeat(64),
    }],
  }));
  assert.equal(mismatchedPackage.valid, false);
  assert.ok(mismatchedPackage.issues.includes("package 0 source_sha256 does not match manifest"));
});

test("stable update manifests cannot point at debug packages", () => {
  const stableDebug = validateUpdateManifest(manifest({
    channel: "stable",
    packages: [{
      platform: "windows",
      profile: "debug",
      path: "dist-desktop/windows/debug",
      package_sha256: packageHash,
      size_bytes: 123456,
      source_sha256: source,
    }],
  }));
  assert.equal(stableDebug.valid, false);
  assert.ok(stableDebug.issues.includes("package 0 stable channel requires release profile"));
  assert.equal(decideUpdate(manifest({
    channel: "stable",
    packages: [{
      platform: "windows",
      profile: "debug",
      path: "dist-desktop/windows/debug",
      package_sha256: packageHash,
      size_bytes: 123456,
      source_sha256: source,
    }],
  }), {
    platform: "windows",
    profile: "debug",
    version: "0.1.0",
    channel: "stable",
  }).decision, UPDATE_DECISIONS.INVALID);
});

test("update checks stay cheap for startup and settings surfaces", () => {
  const update = manifest({
    channel: "stable",
    packages: [{
      platform: "windows",
      profile: "release",
      path: "dist-desktop/windows/release",
      package_sha256: packageHash,
      size_bytes: 123456,
      source_sha256: source,
    }],
  });
  const started = performance.now();
  let apply = 0;
  for (let index = 0; index < 10000; index += 1) {
    const result = decideUpdate(update, {
      platform: "windows",
      profile: "release",
      version: "0.1.0",
      channel: "stable",
    });
    if (result.decision === UPDATE_DECISIONS.APPLY) apply += 1;
  }
  const ms = performance.now() - started;
  assert.equal(apply, 10000);
  assert.ok(ms <= 90, `update decisions took ${ms.toFixed(3)}ms`);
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
