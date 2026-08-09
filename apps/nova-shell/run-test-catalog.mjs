import { spawn } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  finalizeTestReportSource,
  mergeTestReports,
  metricsForCommandOutput,
  parseEngineTestRunRecord,
  selectTestsForRunRequest,
} from "./src/test-runner-model.js";
import { terminateProcessTree } from "./process-guard.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "../..");
const dataFile = resolve(here, "src/shell-data.json");
const tokensFile = resolve(root, "design/tokens.json");
const sourceResults = resolve(here, "src/test-results.json");
const distResults = resolve(here, "dist/test-results.json");
const args = new Set(process.argv.slice(2));
const getArg = (name) => {
  const prefix = `${name}=`;
  return process.argv.slice(2).find((item) => item.startsWith(prefix))?.slice(prefix.length) || null;
};

const QUICK_IDS = new Set(["design-source", "shell-contracts", "native-host-contracts", "api-observability", "agent-security-model", "agent-automation-model", "agent-mode-model", "adblock-model", "download-model", "extensions-model", "devtools-model", "resources-model", "browser-session-model", "model-core", "command-surface", "shell-view-model", "shell-navigation-flow", "profile-session-flow", "developer-panel", "desktop-build-model", "find-model", "capture-model", "focus-model", "live-data", "link-hints-model", "site-controls-model", "vault-model", "settings-model", "profile-session-model", "virtual-list", "library-surface", "runner-requests", "bundle-build", "startup-240-tabs", "shell-real-tabs-240", "incremental-build", "real-tabs"]);

function nowIso() {
  return new Date().toISOString();
}

function commandForDisplay(command) {
  return command.replaceAll("\\", "/");
}

async function readRunRequest() {
  const requestText = getArg("--request");
  const requestFile = getArg("--request-file");
  const engineRecord = getArg("--engine-record");
  if (engineRecord) return parseEngineTestRunRecord(engineRecord);
  if (requestText) return JSON.parse(requestText);
  if (requestFile) return JSON.parse(await readFile(resolve(root, requestFile), "utf8"));
  return null;
}

async function currentSourceSha256() {
  try {
    const tokens = JSON.parse(await readFile(tokensFile, "utf8"));
    return String(tokens.source_sha256 || "").toUpperCase();
  } catch {
    return "";
  }
}

function runCommand(command, timeoutMs = 120000) {
  const started = performance.now();
  return new Promise((resolveRun) => {
    let finished = false;
    const child = spawn(command, {
      cwd: root,
      shell: true,
      windowsHide: true,
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    const timer = setTimeout(async () => {
      if (finished) return;
      finished = true;
      let cleanup = null;
      try {
        cleanup = await terminateProcessTree(child, `catalog test command: ${command}`);
      } catch (error) {
        cleanup = { error: String(error?.message || error) };
      }
      resolveRun({
        status: "failed",
        exit_code: null,
        duration_ms: Math.round(performance.now() - started),
        output_tail: `timed out after ${timeoutMs}ms\ncleanup=${JSON.stringify(cleanup)}\n${stdout}\n${stderr}`.trim().slice(-3000),
      });
    }, timeoutMs);
    child.stdout.on("data", (chunk) => { stdout += chunk.toString(); });
    child.stderr.on("data", (chunk) => { stderr += chunk.toString(); });
    child.on("error", (error) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      resolveRun({
        status: "failed",
        exit_code: null,
        duration_ms: Math.round(performance.now() - started),
        output_tail: String(error.stack || error.message || error).slice(-3000),
      });
    });
    child.on("exit", (code) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      const output = `${stdout}\n${stderr}`.trim();
      const metrics = metricsForCommandOutput(output);
      resolveRun({
        status: code === 0 ? "passed" : "failed",
        exit_code: code,
        duration_ms: Math.round(performance.now() - started),
        ...(metrics ? { metrics } : {}),
        output_tail: output.slice(-3000),
      });
    });
  });
}

async function writeReport(report, sourceSha256 = null) {
  sourceSha256 ||= await currentSourceSha256();
  let nextReport = finalizeTestReportSource(report, sourceSha256);
  if (args.has("--merge-source")) {
    try {
      const previous = JSON.parse(await readFile(sourceResults, "utf8"));
      nextReport = mergeTestReports(previous, nextReport);
    } catch {
      nextReport = mergeTestReports(null, nextReport);
    }
  }
  await mkdir(dirname(distResults), { recursive: true });
  await writeFile(distResults, `${JSON.stringify(nextReport, null, 2)}\n`);
  if (args.has("--update-source")) {
    await writeFile(sourceResults, `${JSON.stringify(nextReport, null, 2)}\n`);
  }
  return nextReport;
}

const data = JSON.parse(await readFile(dataFile, "utf8"));
let tests = data.developer?.test_catalog || [];
const category = getArg("--category");
const id = getArg("--id");
const runRequest = await readRunRequest();
let requestedMode = null;
if (runRequest) {
  const selection = selectTestsForRunRequest(tests, runRequest, { quickIds: args.has("--quick") ? QUICK_IDS : null });
  requestedMode = selection.mode;
  if (selection.reason !== "ok") {
    throw new Error(`test run request did not match the allowlisted catalog: ${selection.reason}`);
  }
  tests = selection.selected;
} else if (args.has("--quick")) tests = tests.filter((test) => QUICK_IDS.has(test.id));
if (category) tests = tests.filter((test) => test.category === category);
if (id) tests = tests.filter((test) => test.id === id);

const runSourceSha256 = await currentSourceSha256();

function reportForResults(results, startedAt, { finished = false } = {}) {
  const passed = results.filter((result) => result.status === "passed").length;
  const failed = results.filter((result) => result.status === "failed").length;
  return {
    schema_version: 1,
    source_sha256: runSourceSha256,
    updated: nowIso(),
    mode: requestedMode || (args.has("--quick") ? "quick" : "full"),
    summary: {
      total: results.length,
      passed,
      failed,
      skipped: 0,
      duration_ms: Math.round(performance.now() - startedAt),
    },
    results,
    ...(finished ? {} : { in_progress: true }),
  };
}

if (args.has("--dry-run")) {
  const report = {
    schema_version: 1,
    source_sha256: runSourceSha256,
    updated: nowIso(),
    mode: requestedMode || "dry-run",
    summary: { total: tests.length, passed: 0, failed: 0, skipped: tests.length, duration_ms: 0 },
    results: tests.map((test) => ({
      id: test.id,
      category: test.category,
      label: test.label,
      command: commandForDisplay(test.command),
      target: test.target,
      status: "skipped",
      duration_ms: 0,
      exit_code: null,
      source_sha256: null,
      output_tail: "dry run",
    })),
  };
  const written = await writeReport(report, runSourceSha256);
  console.log(JSON.stringify(written, null, 2));
  process.exit(0);
}

const started = performance.now();
const results = [];
for (const test of tests) {
  process.stdout.write(`Running ${test.id}: ${test.command}\n`);
  const result = await runCommand(test.command, test.timeout_ms || 120000);
  results.push({
    id: test.id,
    category: test.category,
    label: test.label,
    command: commandForDisplay(test.command),
    target: test.target,
    source_sha256: runSourceSha256,
    ...result,
  });
  if (args.has("--update-source") || args.has("--merge-source")) {
    await writeReport(reportForResults(results, started), runSourceSha256);
  }
}

const report = reportForResults(results, started, { finished: true });
const written = await writeReport(report, runSourceSha256);
console.log(JSON.stringify(written, null, 2));
if (results.some((result) => result.status === "failed")) process.exit(1);
