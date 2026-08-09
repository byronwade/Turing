import assert from "node:assert/strict";
import { performance } from "node:perf_hooks";
import {
  extractJsonObjects,
  finalizeTestReportSource,
  mergeTestReports,
  mergedReportMode,
  metricsForCommandOutput,
  inferSourceSha256FromResult,
  sourceStatusForResult,
  parseEngineTestRunRecord,
  selectTestsForRunRequest,
  normalizeTestRunRequest,
  summarizeSourceFreshness,
  summarizeReportResults,
} from "./src/test-runner-model.js";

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

const catalog = [
  { id: "shell-contracts", category: "security" },
  { id: "api-observability", category: "security" },
  { id: "developer-panel", category: "ui" },
  { id: "bundle-build", category: "performance" },
  { id: "real-tabs-240", category: "performance" },
];

test("engine test run records parse only supported versioned commands", () => {
  assert.deepEqual(parseEngineTestRunRecord("prefix TURING_ENGINE_COMMAND\t1\ttests.run\t{\"id\":\"developer-panel\"}"), {
    type: "tests.run",
    payload: { id: "developer-panel" },
  });
  assert.deepEqual(parseEngineTestRunRecord("TURING_ENGINE_COMMAND\t1\ttests.run-category\t{\"category\":\"security\"}"), {
    type: "tests.run-category",
    payload: { category: "security" },
  });
  assert.deepEqual(parseEngineTestRunRecord("TURING_ENGINE_COMMAND\t1\ttests.run-all\t{}"), {
    type: "tests.run-all",
    payload: {},
  });
  assert.equal(parseEngineTestRunRecord("TURING_ENGINE_COMMAND\t2\ttests.run\t{\"id\":\"developer-panel\"}"), null);
  assert.equal(parseEngineTestRunRecord("TURING_ENGINE_COMMAND\t1\twindow.close\t{}"), null);
  assert.equal(parseEngineTestRunRecord("TURING_ENGINE_COMMAND\t1\ttests.run\t{bad"), null);
});

test("test run requests normalize valid ids, categories, and all-runs", () => {
  assert.deepEqual(normalizeTestRunRequest({ type: "tests.run", payload: { id: " developer-panel " } }), {
    type: "tests.run",
    payload: { id: "developer-panel" },
  });
  assert.deepEqual(normalizeTestRunRequest({ type: "tests.run-category", payload: { category: " ui " } }), {
    type: "tests.run-category",
    payload: { category: "ui" },
  });
  assert.deepEqual(normalizeTestRunRequest({ type: "tests.run-all", payload: { ignored: true } }), {
    type: "tests.run-all",
    payload: {},
  });
  assert.equal(normalizeTestRunRequest({ type: "tests.run", payload: {} }), null);
  assert.equal(normalizeTestRunRequest({ type: "tests.run-category", payload: {} }), null);
  assert.equal(normalizeTestRunRequest({ type: "shell.exec", payload: { command: "npm test" } }), null);
});

test("catalog selection never runs outside the allowlisted catalog", () => {
  assert.deepEqual(selectTestsForRunRequest(catalog, { type: "tests.run", payload: { id: "developer-panel" } }).selected.map((test) => test.id), ["developer-panel"]);
  assert.deepEqual(selectTestsForRunRequest(catalog, { type: "tests.run-category", payload: { category: "security" } }).selected.map((test) => test.id), ["shell-contracts", "api-observability"]);
  assert.deepEqual(selectTestsForRunRequest(catalog, { type: "tests.run-all", payload: {} }).selected.map((test) => test.id), catalog.map((test) => test.id));
  assert.equal(selectTestsForRunRequest(catalog, { type: "tests.run", payload: { id: "missing" } }).reason, "no-matching-tests");
  assert.equal(selectTestsForRunRequest(catalog, { type: "shell.exec", payload: { command: "npm test" } }).reason, "invalid-request");
});

test("quick request selection intersects requested all-runs with quick ids", () => {
  const quickIds = new Set(["developer-panel", "bundle-build"]);
  const selected = selectTestsForRunRequest(catalog, { type: "tests.run-all", payload: {} }, { quickIds });
  assert.deepEqual(selected.selected.map((test) => test.id), ["developer-panel", "bundle-build"]);
  assert.equal(selected.mode, "requested-all");
});

test("large allowlisted catalog request selection stays cheap", () => {
  const largeCatalog = Array.from({ length: 10000 }, (_, index) => ({
    id: `test-${index}`,
    category: index % 2 === 0 ? "performance" : "ui",
  }));
  const { value: selected, ms } = measure("select performance from 10000 tests", () => selectTestsForRunRequest(
    largeCatalog,
    { type: "tests.run-category", payload: { category: "performance" } },
  ), 10);
  assert.equal(selected.selected.length, 5000);
  assert.equal(selected.reason, "ok");
  return { selection_ms: ms };
});

test("command output metrics extract real-tab stress JSON from noisy output", () => {
  const output = `before\n{
    "count": 240,
    "mode": "open",
    "profile": "fast",
    "contexts": 240,
    "ok": 240,
    "failed": 0,
    "totalMs": 119794,
    "p50Ms": 194,
    "p95Ms": 925
  }\nreal-tab stress progress: 240/240 ok=240 failed=0`;
  assert.deepEqual(extractJsonObjects("noise {not json}\n{\"a\":1}"), [{ a: 1 }]);
  assert.deepEqual(metricsForCommandOutput(output), {
    kind: "real-tabs",
    count: 240,
    contexts: 240,
    ok: 240,
    failed: 0,
    totalMs: 119794,
    p50Ms: 194,
    p95Ms: 925,
    mode: "open",
    profile: "fast",
  });
  assert.equal(metricsForCommandOutput("no json here"), null);
});

test("command output metrics extract shell-owned real-tab stress JSON", () => {
  const output = `before\n{
    "kind": "shell-real-tabs",
    "count": 240,
    "created": 240,
    "actualNetwork": 90,
    "simulated": 150,
    "openMs": 18.42,
    "tabCount": 240,
    "visibleTabCount": 24,
    "renderedTabChips": 24,
    "browserAttachedLoads": 3,
    "browserSuspendedTabs": 237,
    "commandMode": "bulk",
    "commandCounts": {
      "tabsCreate": 0,
      "tabsBulkCreate": 1,
      "browserLoadStart": 0,
      "browserLoadBatchStart": 1,
      "tabCommands": 240,
      "loadStartCommands": 240
    }
  }\nafter`;
  assert.deepEqual(metricsForCommandOutput(output), {
    kind: "shell-real-tabs",
    count: 240,
    created: 240,
    actualNetwork: 90,
    simulated: 150,
    openMs: 18.42,
    tabCount: 240,
    visibleTabCount: 24,
    renderedTabChips: 24,
    browserAttachedLoads: 3,
    browserSuspendedTabs: 237,
    tabsCreate: 0,
    tabsBulkCreate: 1,
    browserLoadStart: 0,
    browserLoadBatchStart: 1,
    tabCommands: 240,
    loadStartCommands: 240,
    commandMode: "bulk",
  });
});

test("test reports merge requested runs without losing long stress evidence", () => {
  const oldHash = "A".repeat(64);
  const newHash = "B".repeat(64);
  const previous = {
    schema_version: 1,
    source_sha256: oldHash,
    updated: "2026-07-22T18:00:00.000Z",
    mode: "quick+merge+merge",
    results: [
      { id: "developer-panel", status: "passed", duration_ms: 10, source_sha256: oldHash },
      {
        id: "real-tabs-240",
        status: "passed",
        duration_ms: 95973,
        source_sha256: oldHash,
        metrics: {
          kind: "real-tabs",
          count: 240,
          contexts: 240,
          ok: 240,
          failed: 0,
          totalMs: 94771,
          p95Ms: 762,
          mode: "open",
          profile: "fast",
        },
      },
    ],
  };
  const incoming = {
    schema_version: 1,
    source_sha256: newHash,
    updated: "2026-07-22T19:00:00.000Z",
    mode: "requested-id:developer-panel",
    results: [
      { id: "developer-panel", status: "failed", duration_ms: 25, source_sha256: newHash },
    ],
  };
  const merged = mergeTestReports(previous, incoming);
  assert.equal(merged.source_sha256, newHash);
  assert.deepEqual(merged.source_freshness, {
    current_source_sha256: newHash,
    current: 1,
    stale: 1,
    unknown: 0,
  });
  assert.equal(merged.mode, "requested-id:developer-panel+merge");
  assert.deepEqual(merged.summary, {
    total: 2,
    passed: 1,
    failed: 1,
    skipped: 0,
    duration_ms: 95998,
  });
  assert.equal(merged.results.find((result) => result.id === "developer-panel").status, "failed");
  assert.equal(merged.results.find((result) => result.id === "developer-panel").source_status, "current");
  assert.equal(merged.results.find((result) => result.id === "real-tabs-240").source_status, "stale");
  assert.equal(merged.results.find((result) => result.id === "real-tabs-240").metrics.contexts, 240);
  assert.equal(mergedReportMode("quick+merge+merge"), "quick+merge");
  assert.deepEqual(summarizeReportResults([{ status: "skipped", duration_ms: 1 }, { status: "passed", duration_ms: 2 }]), {
    total: 2,
    passed: 1,
    failed: 0,
    skipped: 1,
    duration_ms: 3,
  });
});

test("test report source freshness separates current, stale, and unknown rows", () => {
  const current = "C".repeat(64);
  assert.equal(sourceStatusForResult({ source_sha256: current.toLowerCase() }, current), "current");
  assert.equal(sourceStatusForResult({ source_sha256: "D".repeat(64) }, current), "stale");
  assert.equal(sourceStatusForResult({}, current), "unknown");
  assert.deepEqual(summarizeSourceFreshness([
    { source_sha256: current },
    { source_sha256: "D".repeat(64) },
    {},
  ], current), {
    current_source_sha256: current,
    current: 1,
    stale: 1,
    unknown: 1,
  });
  const finalized = finalizeTestReportSource({
    schema_version: 1,
    results: [
      { id: "a", status: "passed", duration_ms: 1, source_sha256: current },
      { id: "b", status: "passed", duration_ms: 2, source_sha256: "D".repeat(64) },
      { id: "c", status: "skipped", duration_ms: 0 },
    ],
  }, current);
  assert.deepEqual(finalized.summary, { total: 3, passed: 2, failed: 0, skipped: 1, duration_ms: 3 });
  assert.deepEqual(finalized.results.map((result) => result.source_status), ["current", "stale", "unknown"]);
  assert.equal(inferSourceSha256FromResult({ output_tail: `Nova shell built: 1 bytes total, source ${current.toLowerCase()}` }), current);
  assert.equal(inferSourceSha256FromResult({ output_tail: `validation passed sha256=${current}` }), current);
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
