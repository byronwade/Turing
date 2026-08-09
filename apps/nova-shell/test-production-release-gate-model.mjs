import assert from "node:assert/strict";
import { performance } from "node:perf_hooks";
import {
  normalizeProductionCredentialState,
  validateProductionReleaseGate,
} from "./src/production-release-gate-model.js";

const tests = [];
const sha = "A".repeat(64);

function test(name, fn) {
  tests.push({ name, fn });
}

function readySnapshot(platform) {
  return {
    production: {
      platform,
      profile: "release",
      productionReady: true,
      issueCount: 0,
      issues: [],
    },
  };
}

const readyCatalog = {
  summary: { total: 53, passed: 53, failed: 0, skipped: 0 },
  source_freshness: { current: 53, stale: 0, unknown: 0 },
};

const readyEnv = {
  WINDOWS_SIGN_CERT_THUMBPRINT: "B".repeat(40),
  WINDOWS_SIGN_TIMESTAMP_URL: "https://timestamp.example.com",
  MACOS_CODESIGN_IDENTITY: "Developer ID Application: Nova Browser, Inc. (TEAMID1234)",
  MACOS_TEAM_ID: "TEAMID1234",
  MACOS_NOTARY_KEYCHAIN_PROFILE: "nova-browser-notary",
};

test("release gate is ready only when both platforms, credentials, catalog, and macOS runner are ready", () => {
  const gate = validateProductionReleaseGate({
    snapshots: [readySnapshot("windows"), readySnapshot("macos")],
    credentials: normalizeProductionCredentialState(readyEnv),
    testResults: readyCatalog,
    macosWorkflowReady: true,
  });
  assert.equal(gate.productionReady, true);
  assert.equal(gate.issueCount, 0);
  assert.deepEqual(gate.ownerActions, []);
});

test("release gate names owner actions for missing Windows and macOS signing credentials without leaking secret values", () => {
  const gate = validateProductionReleaseGate({
    snapshots: [readySnapshot("windows"), readySnapshot("macos")],
    credentials: normalizeProductionCredentialState({ MACOS_NOTARY_PASSWORD: "very-secret" }),
    testResults: readyCatalog,
    macosWorkflowReady: false,
  });
  assert.equal(gate.productionReady, false);
  assert.ok(gate.issues.includes("windows release credentials are not ready"));
  assert.ok(gate.issues.includes("macos release credentials are not ready"));
  assert.ok(gate.ownerActions.some((item) => item.id === "windows-signing-certificate"));
  assert.ok(gate.ownerActions.some((item) => item.id === "macos-developer-id"));
  assert.ok(gate.ownerActions.some((item) => item.id === "macos-release-runner"));
  assert.ok(!JSON.stringify(gate).includes("very-secret"));
});

test("release gate blocks missing or failed production snapshots", () => {
  const gate = validateProductionReleaseGate({
    snapshots: [{
      production: {
        platform: "windows",
        profile: "release",
        productionReady: false,
        issueCount: 4,
        issues: [
          "windows artifact must be signed",
          "windows timestamp URL must be https",
          "runtime smoke must prove styled early paint",
          "runtime browser attach must stay <= 10ms",
        ],
      },
    }],
    credentials: normalizeProductionCredentialState(readyEnv),
    testResults: readyCatalog,
    macosWorkflowReady: true,
  });
  assert.equal(gate.productionReady, false);
  assert.ok(gate.issues.includes("windows production snapshot is not ready"));
  assert.ok(gate.issues.includes("windows: windows artifact must be signed"));
  assert.ok(gate.issues.includes("windows: windows timestamp URL must be https"));
  assert.ok(gate.issues.includes("macos production snapshot is required"));
  assert.ok(gate.ownerActions.some((item) => item.id === "windows-signing-certificate"));
  assert.ok(gate.ownerActions.some((item) => item.id === "windows-timestamp"));
  assert.ok(gate.ownerActions.some((item) => item.id === "windows-early-paint-proof"));
  assert.ok(gate.ownerActions.some((item) => item.id === "macos-production-snapshot"));
});

test("release gate blocks stale or failing developer test catalog evidence", () => {
  const gate = validateProductionReleaseGate({
    snapshots: [readySnapshot("windows"), readySnapshot("macos")],
    credentials: normalizeProductionCredentialState(readyEnv),
    testResults: {
      summary: { total: 53, passed: 52, failed: 1, skipped: 0 },
      source_freshness: { current: 52, stale: 1, unknown: 0 },
    },
    macosWorkflowReady: true,
  });
  assert.equal(gate.productionReady, false);
  assert.ok(gate.issues.includes("developer test catalog must be fully passing and current-source"));
  assert.ok(gate.ownerActions.some((item) => item.id === "test-catalog-current"));
});

test("release gate stays bounded for dashboard refreshes", () => {
  const started = performance.now();
  let blocked = 0;
  for (let index = 0; index < 10000; index += 1) {
    const gate = validateProductionReleaseGate({
      snapshots: [readySnapshot("windows"), index % 2 === 0 ? readySnapshot("macos") : { production: { platform: "macos", productionReady: false, issues: ["macOS notarization is required"] } }],
      credentials: normalizeProductionCredentialState(readyEnv),
      testResults: readyCatalog,
      macosWorkflowReady: true,
    });
    if (!gate.productionReady) blocked += 1;
  }
  const ms = performance.now() - started;
  assert.equal(blocked, 5000);
  assert.ok(ms <= 250, `release gate validation took ${ms.toFixed(3)}ms`);
  return { ms: Number(ms.toFixed(3)), sha };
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
