import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { performance } from "node:perf_hooks";
import {
  DESKTOP_WORKFLOW,
  buildDesktopPlan,
  summarizeDesktopPlan,
} from "./src/desktop-build-model.js";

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

test("windows desktop builds are local and package shell assets with the host binary", () => {
  const plan = buildDesktopPlan({ platform: "windows", release: true });
  assert.deepEqual(plan.requestedPlatforms, ["windows"]);
  assert.equal(plan.profile, "release");
  assert.equal(plan.windowsDesktopReady, true);
  const target = plan.targets[0];
  assert.equal(target.platform, "windows");
  assert.equal(target.strategy, "local");
  assert.equal(target.binaryRel, "dist-desktop/cargo-target/windows/release/turing-nova.exe");
  assert.equal(target.shellAssetsRel, "apps/nova-shell/dist");
  assert.ok(target.command.includes("-Release"));
  assert.ok(target.workflowChecks.includes("cargo test --locked -p turing-nova"));
});

test("macOS builds from Windows are explicit remote GitHub Actions requests", () => {
  const plan = buildDesktopPlan({
    platform: "macos",
    release: true,
    remoteMac: true,
    ref: "feature/nova-shell",
  });
  const target = plan.targets[0];
  assert.equal(target.platform, "macos");
  assert.equal(target.strategy, "github-actions-macos-runner");
  assert.equal(target.runnableFromWindows, true);
  assert.equal(target.workflow, DESKTOP_WORKFLOW);
  assert.deepEqual(target.workflowInput, { platform: "macos", ref: "feature/nova-shell" });
  assert.ok(target.command.includes("-RemoteMac"));
  assert.ok(target.steps[0].includes("verify desktop-host-build.yml is published"));
  assert.ok(target.steps[1].includes("gh workflow run"));
  assert.ok(target.workflowChecks.includes("cargo test --locked -p turing-nova"));
  assert.ok(target.workflowChecks.some((check) => check.includes("gh workflow view desktop-host-build.yml")));
  assert.ok(target.workflowChecks.some((check) => check.includes("sign:macos-app:preflight")));
  assert.ok(target.workflowChecks.some((check) => check.includes("write:desktop-production-readiness")));
  assert.ok(target.workflowChecks.some((check) => check.includes("screenshot:window")));
  assert.ok(target.steps.some((step) => step.includes("macos-release-signing.json")));
  assert.ok(target.steps.some((step) => step.includes("macos-release-production-readiness.json")));
});

test("all-platform plans surface the macOS remote requirement instead of pretending local cross-builds exist", () => {
  const plan = buildDesktopPlan({ platform: "all", release: false, remoteMac: false, ref: "bad ref with spaces" });
  const summary = summarizeDesktopPlan(plan);
  assert.deepEqual(plan.requestedPlatforms, ["windows", "macos"]);
  assert.equal(plan.profile, "debug");
  assert.equal(plan.windowsDesktopReady, false);
  assert.equal(summary.total, 2);
  assert.equal(summary.local, 1);
  assert.equal(summary.remote, 1);
  assert.deepEqual(summary.artifacts, ["nova-browser-windows", "nova-browser-macos"]);
  assert.equal(plan.targets[1].workflowInput.ref, "main");
  assert.ok(plan.targets[1].reason.includes("RemoteMac"));
});

test("desktop build planning stays cheap enough for settings and developer panels", () => {
  const { value, ms } = measure("buildDesktopPlan(10000)", () => {
    let runnable = 0;
    for (let index = 0; index < 10000; index += 1) {
      const plan = buildDesktopPlan({
        platform: index % 3 === 0 ? "windows" : index % 3 === 1 ? "macos" : "all",
        release: index % 2 === 0,
        remoteMac: index % 5 !== 0,
        ref: `branch-${index}`,
      });
      if (plan.windowsDesktopReady) runnable += 1;
    }
    return runnable;
  }, 90);
  assert.ok(value > 0);
  return { ms };
});

test("PowerShell desktop build script records packaged artifacts and remote macOS requirements", () => {
  const script = readFileSync("../../tools/build-desktop.ps1", "utf8");
  assert.ok(script.includes("dist-desktop"));
  assert.ok(script.includes("build-manifest.json"));
  assert.ok(script.includes("Copy-ShellAssets"));
  assert.ok(script.includes("desktop-host-build.yml"));
  assert.ok(script.includes("Write-MacRemoteRequired"));
  assert.ok(script.includes("Assert-RemoteMacWorkflowReady"));
  assert.ok(script.includes("desktop-host-build.yml is not available on GitHub ref"));
  assert.ok(script.includes("--yaml"));
  assert.ok(script.includes("Assert-ArtifactPath"));
  assert.ok(script.includes("CARGO_TARGET_DIR"));
});

test("desktop GitHub Actions workflow tests, packages, and exposes macOS screenshot capture", () => {
  const workflow = readFileSync("../../.github/workflows/desktop-host-build.yml", "utf8");
  assert.ok(workflow.includes("Run shell platform contracts"));
  assert.ok(workflow.includes("Run native host contracts"));
  assert.ok(workflow.includes("Run full source-current test catalog"));
  assert.ok(workflow.includes("Package Windows desktop artifact"));
  assert.ok(workflow.includes("Verify Windows desktop package"));
  assert.ok(workflow.includes("Write Windows update manifest"));
  assert.ok(workflow.includes("Write Windows Nova Browser MSIX"));
  assert.ok(workflow.includes("Write Windows production readiness snapshot"));
  assert.ok(workflow.includes("Package macOS desktop artifact"));
  assert.ok(workflow.includes("Verify macOS desktop package"));
  assert.ok(workflow.includes("Write macOS update manifest"));
  assert.ok(workflow.includes("Write macOS Nova Browser app bundle"));
  assert.ok(workflow.includes("Sign and notarize macOS app when release credentials are available"));
  assert.ok(workflow.includes("Write macOS production readiness snapshot"));
  assert.ok(workflow.includes("sign:macos-app"));
  assert.ok(workflow.includes("dist-desktop/macos-release-signing.json"));
  assert.ok(workflow.includes("dist-desktop/macos-release-production-readiness.json"));
  assert.ok(workflow.includes("dist-desktop/windows-release-production-readiness.json"));
  assert.ok(workflow.includes("nova-browser-windows"));
  assert.ok(workflow.includes("nova-browser-macos"));
  assert.ok(workflow.includes("dist-desktop/macos/release/build-manifest.json"));
  assert.ok(workflow.includes("Detect Servo for screenshot capture"));
  assert.ok(workflow.includes("Capture macOS-mode chrome screenshots when Servo is available"));
  assert.ok(workflow.includes("steps.servo.outputs.available == 'true'"));
  assert.ok(workflow.includes("TURING_SERVO was not provided or is not executable; skipping screenshot capture."));
  assert.ok(workflow.includes("tmp-screenshots/**"));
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
