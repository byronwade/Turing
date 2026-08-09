import assert from "node:assert/strict";
import { performance } from "node:perf_hooks";
import {
  DEFAULT_DEVTOOLS_LOGS,
  DEVTOOLS_CAUSAL_QUESTIONS,
  DEVTOOLS_DOM_TREE,
  DEVTOOLS_NETWORK_ROWS,
  DEVTOOLS_SOURCE_CODE,
  appendDevtoolsEvaluation,
  buildDevtoolsCommand,
  buildDevtoolsDiagnosticBundle,
  buildDevtoolsNetworkView,
  evaluateDevtoolsConsole,
} from "./src/devtools-model.js";

const tests = [];

function test(name, fn) {
  tests.push({ name, fn });
}

test("default DevTools fixtures are bounded and complete", () => {
  assert.equal(DEFAULT_DEVTOOLS_LOGS.length, 5);
  assert.equal(DEVTOOLS_CAUSAL_QUESTIONS.length, 5);
  assert.equal(DEVTOOLS_DOM_TREE.length, 10);
  assert.equal(DEVTOOLS_NETWORK_ROWS.length, 12);
  assert.equal(DEVTOOLS_SOURCE_CODE.length, 16);
});

test("network view summarizes requests without reading raw payloads", () => {
  const view = buildDevtoolsNetworkView(DEVTOOLS_NETWORK_ROWS, 99);
  assert.equal(view.selectedIndex, 11);
  assert.equal(view.summary.requests, 12);
  assert.equal(view.summary.blocked, 2);
  assert.equal(view.summary.transferredKb, 259.6);
  assert.equal(view.summary.finishMs, 210);
  assert.equal(view.summary.label, "12 requests - 259.6 kB transferred - Finish 210 ms - 2 blocked by Shield");
});

test("console evaluation records only echo/result log rows", () => {
  const evaluation = evaluateDevtoolsConsole("128*0.85");
  assert.equal(evaluation.accepted, true);
  assert.equal(evaluation.input, "128*0.85");
  assert.equal(evaluation.result, "108.8");

  const next = appendDevtoolsEvaluation(DEFAULT_DEVTOOLS_LOGS, "128*0.85");
  assert.equal(next.logs.length, DEFAULT_DEVTOOLS_LOGS.length + 2);
  assert.deepEqual(next.logs.at(-2), ["echo", "128*0.85", ""]);
  assert.deepEqual(next.logs.at(-1), ["result", "108.8", ""]);

  const skipped = appendDevtoolsEvaluation(next.logs, "   ");
  assert.equal(skipped.logs, next.logs);
  assert.equal(skipped.evaluation.accepted, false);
});

test("diagnostic bundles include summaries and privacy guarantees", () => {
  const bundle = buildDevtoolsDiagnosticBundle({
    logs: [...DEFAULT_DEVTOOLS_LOGS, ["echo", "document.cookie", ""], ["result", "undefined", ""]],
    selectedTab: "causal",
  });
  assert.equal(bundle.schema_version, 1);
  assert.equal(bundle.selected_tab, "causal");
  assert.equal(bundle.console.messages, 7);
  assert.equal(bundle.console.counts.echo, 1);
  assert.equal(bundle.console.counts.result, 1);
  assert.equal(bundle.network.requests, 12);
  assert.deepEqual(bundle.privacy, {
    raw_payloads: false,
    cookies: false,
    passwords: false,
    form_values: false,
  });
});

test("commands expose typed host intent without raw console text", () => {
  assert.deepEqual(buildDevtoolsCommand("evaluate", { query: "document.cookie", tab: "console" }), {
    commandType: "devtools.console.evaluate",
    payload: {
      action: "evaluate",
      tab: "console",
      id: null,
      query_length: 15,
    },
  });
  assert.deepEqual(buildDevtoolsCommand("selectNetwork", { id: 4, tab: "network" }), {
    commandType: "devtools.network.select",
    payload: {
      action: "selectNetwork",
      tab: "network",
      id: 4,
    },
  });
  assert.equal(buildDevtoolsCommand("record", { tab: "causal" }).commandType, "devtools.record");
  assert.equal(buildDevtoolsCommand("unknown").commandType, "devtools.mark");
});

test("large log and network summaries stay bounded", () => {
  const logs = Array.from({ length: 10000 }, (_, i) => [i % 2 ? "log" : "warn", "msg", ""]);
  const rows = Array.from({ length: 10000 }, (_, i) => ["fetch", `r-${i}`, i % 31 === 0 ? 0 : 200, "1.5 kB", i % 400, 0, 1, "#fff"]);
  const started = performance.now();
  const bundle = buildDevtoolsDiagnosticBundle({ logs, networkRows: rows, selectedTab: "network" });
  const duration = performance.now() - started;
  assert.equal(bundle.console.messages, 10000);
  assert.equal(bundle.network.requests, 10000);
  assert.ok(bundle.network.blocked > 300);
  assert.ok(duration < 35, `expected <=35ms, got ${duration.toFixed(3)}ms`);
});

const started = performance.now();
const results = [];
for (const item of tests) {
  const testStarted = performance.now();
  try {
    item.fn();
    results.push({
      name: item.name,
      status: "passed",
      duration_ms: Number((performance.now() - testStarted).toFixed(3)),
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
