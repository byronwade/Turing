import assert from "node:assert/strict";
import { performance } from "node:perf_hooks";
import {
  buildWindowsSignToolArgs,
  normalizeWindowsSigningOptions,
  validateWindowsSigningEvidence,
} from "./src/windows-signing-model.js";

const tests = [];
const sha = "A".repeat(64);
const thumbprint = "B".repeat(40);

function test(name, fn) {
  tests.push({ name, fn });
}

test("pfx signing requires password from environment and never from command arguments", () => {
  const unsafe = normalizeWindowsSigningOptions({
    certPath: "C:/certs/nova.pfx",
    certPassword: "secret",
    timestampUrl: "https://timestamp.example.com",
  }, { WINDOWS_SIGN_CERT_PASSWORD: "secret" });
  assert.equal(unsafe.ready, false);
  assert.ok(unsafe.issues.includes("certificate password must come from an environment variable, not command arguments"));

  const safe = buildWindowsSignToolArgs({
    input: "dist-desktop/windows/release/nova-browser.msix",
    certPath: "C:/certs/nova.pfx",
    timestampUrl: "https://timestamp.example.com",
    env: { WINDOWS_SIGN_CERT_PASSWORD: "secret" },
  });
  assert.equal(safe.ready, true);
  assert.deepEqual(safe.args.slice(0, 7), ["sign", "/fd", "SHA256", "/td", "SHA256", "/tr", "https://timestamp.example.com"]);
  assert.ok(safe.args.includes("/f"));
  assert.ok(safe.args.includes("/p"));
});

test("certificate-store signing accepts thumbprints and https timestamps", () => {
  const command = buildWindowsSignToolArgs({
    input: "dist-desktop/windows/release/nova-browser.msix",
    thumbprint,
    timestampUrl: "https://timestamp.example.com",
    env: {},
  });
  assert.equal(command.ready, true);
  assert.ok(command.args.includes("/sha1"));
  assert.ok(command.args.includes(thumbprint));
  assert.ok(command.args.includes("/s"));
});

test("signing options reject insecure timestamps and missing certificates", () => {
  const result = normalizeWindowsSigningOptions({
    timestampUrl: "http://timestamp.example.com",
  }, {});
  assert.equal(result.ready, false);
  assert.ok(result.issues.includes("timestamp URL must be https"));
  assert.ok(result.issues.includes("certificate path or thumbprint is required"));
});

test("production signing evidence must match the current installer hash", () => {
  const valid = validateWindowsSigningEvidence({
    platform: "windows",
    profile: "release",
    signed: true,
    verification_status: "valid",
    certificate_thumbprint: thumbprint,
    publisher: "CN=Nova Browser",
    timestamp_url: "https://timestamp.example.com",
    artifact_sha256: sha,
  }, { sha256: sha });
  assert.equal(valid.valid, true);

  const stale = validateWindowsSigningEvidence({
    platform: "windows",
    profile: "release",
    signed: true,
    verification_status: "valid",
    certificate_thumbprint: thumbprint,
    publisher: "CN=Nova Browser",
    timestamp_url: "https://timestamp.example.com",
    artifact_sha256: sha,
  }, { sha256: "C".repeat(64) });
  assert.equal(stale.valid, false);
  assert.ok(stale.issues.includes("signing evidence artifact sha256 must match current installer"));
});

test("signing evidence validation stays bounded for release dashboards", () => {
  const evidence = [];
  for (let index = 0; index < 10000; index += 1) {
    evidence.push({
      platform: "windows",
      profile: "release",
      signed: true,
      verification_status: "valid",
      certificate_thumbprint: thumbprint,
      publisher: "CN=Nova Browser",
      timestamp_url: "https://timestamp.example.com",
      artifact_sha256: sha,
    });
  }
  const started = performance.now();
  const invalid = evidence
    .map((item) => validateWindowsSigningEvidence(item, { sha256: sha }))
    .filter((result) => !result.valid);
  const ms = performance.now() - started;
  assert.equal(invalid.length, 0);
  assert.ok(ms <= 90, `signing evidence validation took ${ms.toFixed(3)}ms`);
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
