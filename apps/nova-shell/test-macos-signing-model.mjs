import assert from "node:assert/strict";
import { performance } from "node:perf_hooks";
import {
  buildMacosCodeSignArgs,
  buildMacosNotarySubmitArgs,
  normalizeMacosSigningOptions,
  validateMacosSigningEvidence,
} from "./src/macos-signing-model.js";

const tests = [];
const sha = "A".repeat(64);

function test(name, fn) {
  tests.push({ name, fn });
}

const env = {
  MACOS_CODESIGN_IDENTITY: "Developer ID Application: Nova Browser, Inc. (TEAMID1234)",
  MACOS_TEAM_ID: "TEAMID1234",
  MACOS_NOTARY_KEYCHAIN_PROFILE: "nova-browser-notary",
};

test("macOS signing options require app, dmg, identity, team, hardened runtime, and notary credentials", () => {
  const missing = normalizeMacosSigningOptions({}, {});
  assert.equal(missing.ready, false);
  assert.ok(missing.issues.includes("macOS app path is required"));
  assert.ok(missing.issues.includes("macOS dmg path is required"));
  assert.ok(missing.issues.includes("Developer ID Application signing identity is required"));
  assert.ok(missing.issues.includes("macOS team id is required"));
  assert.ok(missing.issues.includes("notarytool keychain profile or Apple ID credentials are required"));

  const ready = normalizeMacosSigningOptions({
    appPath: "dist-desktop/macos/release/Nova Browser.app",
    dmgPath: "dist-desktop/macos/release/Nova Browser.dmg",
  }, env);
  assert.equal(ready.ready, true);
  assert.equal(ready.bundleId, "com.nova.browser");
  assert.equal(ready.hardenedRuntime, true);
});

test("codesign command enables hardened runtime and optional entitlements", () => {
  const command = buildMacosCodeSignArgs({
    appPath: "dist-desktop/macos/release/Nova Browser.app",
    dmgPath: "dist-desktop/macos/release/Nova Browser.dmg",
    entitlementsPath: "apps/nova-shell/macos-entitlements.plist",
    env,
  });
  assert.equal(command.ready, true);
  assert.deepEqual(command.args.slice(0, 5), ["--force", "--deep", "--timestamp", "--options", "runtime"]);
  assert.ok(command.args.includes("--sign"));
  assert.ok(command.args.includes(env.MACOS_CODESIGN_IDENTITY));
  assert.ok(command.args.includes("--entitlements"));
});

test("notarytool accepts keychain profile or Apple ID credentials without CLI password input", () => {
  const profile = buildMacosNotarySubmitArgs({
    appPath: "dist-desktop/macos/release/Nova Browser.app",
    dmgPath: "dist-desktop/macos/release/Nova Browser.dmg",
    env,
  });
  assert.equal(profile.ready, true);
  assert.deepEqual(profile.args.slice(0, 4), ["notarytool", "submit", "dist-desktop/macos/release/Nova Browser.dmg", "--wait"]);
  assert.ok(profile.args.includes("--keychain-profile"));

  const unsafe = normalizeMacosSigningOptions({
    appPath: "Nova Browser.app",
    dmgPath: "Nova Browser.dmg",
    appleId: "release@example.com",
    password: "secret",
  }, {
    MACOS_CODESIGN_IDENTITY: env.MACOS_CODESIGN_IDENTITY,
    MACOS_TEAM_ID: env.MACOS_TEAM_ID,
    MACOS_NOTARY_PASSWORD: "secret",
  });
  assert.equal(unsafe.ready, false);
  assert.ok(unsafe.issues.includes("notary password must come from an environment variable, not command arguments"));

  const appleId = buildMacosNotarySubmitArgs({
    appPath: "Nova Browser.app",
    dmgPath: "Nova Browser.dmg",
    appleId: "release@example.com",
    env: {
      MACOS_CODESIGN_IDENTITY: env.MACOS_CODESIGN_IDENTITY,
      MACOS_TEAM_ID: env.MACOS_TEAM_ID,
      MACOS_NOTARY_PASSWORD: "secret",
    },
  });
  assert.equal(appleId.ready, true);
  assert.ok(appleId.args.includes("--apple-id"));
  assert.ok(appleId.args.includes("--password"));
  assert.ok(!appleId.args.includes("MACOS_NOTARY_PASSWORD"));
});

test("macOS signing evidence must match the current dmg artifact", () => {
  const valid = validateMacosSigningEvidence({
    platform: "macos",
    profile: "release",
    signed: true,
    hardened_runtime: true,
    notarized: true,
    stapled: true,
    gatekeeper_status: "accepted",
    team_id: "TEAMID1234",
    signing_identity: env.MACOS_CODESIGN_IDENTITY,
    bundle_id: "com.nova.browser",
    artifact_sha256: sha,
  }, { sha256: sha });
  assert.equal(valid.valid, true);

  const stale = validateMacosSigningEvidence({
    platform: "macos",
    profile: "release",
    signed: true,
    hardened_runtime: true,
    notarized: true,
    stapled: true,
    gatekeeper_status: "accepted",
    team_id: "TEAMID1234",
    signing_identity: env.MACOS_CODESIGN_IDENTITY,
    bundle_id: "com.nova.browser",
    artifact_sha256: sha,
  }, { sha256: "C".repeat(64) });
  assert.equal(stale.valid, false);
  assert.ok(stale.issues.includes("macOS signing evidence artifact sha256 must match current installer"));
});

test("macOS signing evidence validation stays bounded for release dashboards", () => {
  const evidence = [];
  for (let index = 0; index < 10000; index += 1) {
    evidence.push({
      platform: "macos",
      profile: "release",
      signed: true,
      hardened_runtime: true,
      notarized: true,
      stapled: true,
      gatekeeper_status: "accepted",
      team_id: "TEAMID1234",
      signing_identity: env.MACOS_CODESIGN_IDENTITY,
      bundle_id: "com.nova.browser",
      artifact_sha256: sha,
    });
  }
  const started = performance.now();
  const invalid = evidence
    .map((item) => validateMacosSigningEvidence(item, { sha256: sha }))
    .filter((result) => !result.valid);
  const ms = performance.now() - started;
  assert.equal(invalid.length, 0);
  assert.ok(ms <= 90, `macOS signing evidence validation took ${ms.toFixed(3)}ms`);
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
