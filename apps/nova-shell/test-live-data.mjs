import assert from "node:assert/strict";
import { performance } from "node:perf_hooks";
import { installEngineBridge } from "./src/engine-bridge.js";
import { installLiveDataReload, loadShellData, SHELL_DATA_EVENT } from "./src/live-data.js";
import { installRuntimeMetrics } from "./src/runtime-metrics.js";
import { installShellApi } from "./src/shell-api.js";

const tests = [];

function test(name, fn) {
  tests.push({ name, fn });
}

function createResponse(body, ok = true, status = 200) {
  return {
    ok,
    status,
    async json() {
      return JSON.parse(JSON.stringify(body));
    },
  };
}

function createFetch({ shellData, testResults, shellOk = true }) {
  const calls = [];
  const fetchImpl = async (url, options = {}) => {
    calls.push({ url: String(url), cache: options.cache || null });
    if (String(url).includes("shell-data.json")) {
      return createResponse(shellData, shellOk, shellOk ? 200 : 503);
    }
    if (String(url).includes("test-results.json")) {
      return createResponse(testResults, Boolean(testResults), testResults ? 200 : 404);
    }
    return createResponse({}, false, 404);
  };
  fetchImpl.calls = calls;
  return fetchImpl;
}

function createDomHarness(href = "file:///nova.html") {
  const listeners = new Map();
  const documentElement = { dataset: {} };
  return {
    window: {
      location: { href },
      __TURING_BOOT_T0__: performance.now() - 2,
      addEventListener(type, handler) {
        const next = listeners.get(type) || [];
        next.push(handler);
        listeners.set(type, next);
      },
      removeEventListener(type, handler) {
        const next = (listeners.get(type) || []).filter((item) => item !== handler);
        listeners.set(type, next);
      },
      dispatchEvent(event) {
        for (const handler of listeners.get(event.type) || []) handler(event);
      },
    },
    document: {
      documentElement,
      querySelector(selector) {
        return selector === ".stage.nova" ? {} : null;
      },
    },
  };
}

async function withDom(harness, fn, fetchImpl = null) {
  const previousWindow = globalThis.window;
  const previousDocument = globalThis.document;
  const previousCustomEvent = globalThis.CustomEvent;
  const previousFetch = globalThis.fetch;
  try {
    globalThis.window = harness.window;
    globalThis.document = harness.document;
    globalThis.CustomEvent = class CustomEvent {
      constructor(type, init = {}) {
        this.type = type;
        this.detail = init.detail;
      }
    };
    if (fetchImpl) globalThis.fetch = fetchImpl;
    return await fn();
  } finally {
    globalThis.window = previousWindow;
    globalThis.document = previousDocument;
    globalThis.CustomEvent = previousCustomEvent;
    globalThis.fetch = previousFetch;
  }
}

test("loadShellData merges editable shell data and latest test results without caching", async () => {
  const fetchImpl = createFetch({
    shellData: { updated: "2026-07-22T20:00:00Z", developer: { test_catalog: [] } },
    testResults: { summary: { total: 30, passed: 30, failed: 0 } },
  });
  const data = await loadShellData(fetchImpl);
  assert.equal(data.updated, "2026-07-22T20:00:00Z");
  assert.equal(data.developer.test_results.summary.passed, 30);
  assert.equal(fetchImpl.calls.length, 2);
  assert.ok(fetchImpl.calls.every((call) => call.cache === "no-store"));
});

test("installLiveDataReload publishes reload events and runtime observability", async () => {
  const harness = createDomHarness();
  const fetchImpl = createFetch({
    shellData: { updated: "2026-07-22T20:05:00Z", developer: { test_catalog: [{ id: "live-data" }] } },
    testResults: { summary: { total: 1, passed: 1, failed: 0 } },
  });
  await withDom(harness, async () => {
    installRuntimeMetrics({
      sourceSha256: "A".repeat(64),
      tokensSha256: "B".repeat(64),
    });
    const seen = [];
    window.addEventListener(SHELL_DATA_EVENT, (event) => seen.push(event.detail?.updated));
    const controller = installLiveDataReload({ pollMs: 9999 });
    await controller.refresh();
    const result = controller.snapshot();
    assert.equal(result.ok, true);
    assert.equal(result.updated, "2026-07-22T20:05:00Z");
    assert.equal(document.documentElement.dataset.turingDataReload, "ok");
    assert.equal(window.__TURING_RUNTIME__.dataReloadStatus, "ok");
    assert.equal(window.__TURING_RUNTIME__.testSummary.passed, 1);
    assert.ok(seen.includes("2026-07-22T20:05:00Z"));
    assert.ok(window.__TURING_OBSERVABILITY__.snapshot().featureTimings.some((item) => item.name === "data.reload"));
    controller.stop();
  }, fetchImpl);
});

test("shell API data refresh dispatches a typed request and returns bounded status", async () => {
  const harness = createDomHarness();
  const fetchImpl = createFetch({
    shellData: { updated: "2026-07-22T20:10:00Z", developer: {} },
    testResults: null,
  });
  await withDom(harness, async () => {
    installRuntimeMetrics({
      sourceSha256: "C".repeat(64),
      tokensSha256: "D".repeat(64),
    });
    installEngineBridge();
    installLiveDataReload({ pollMs: 9999 });
    const api = installShellApi();
    const result = await api.data.refresh({ reason: "developer-settings" });
    assert.equal(result.ok, true);
    assert.equal(result.updated, "2026-07-22T20:10:00Z");
    const snapshot = api.snapshot();
    assert.equal(snapshot.engine.supportedTypes.includes("data.reload"), true);
    assert.equal(snapshot.observability.commandSummary.counts["data.reload"], 1);
    assert.equal(snapshot.data.status, "ok");
    assert.equal(JSON.stringify(snapshot.observability.commandSummary).includes("shell-data"), false);
    window.__TURING_LIVE_DATA__.stop();
  }, fetchImpl);
});

test("shell API data refresh reports unavailable controller without throwing", async () => {
  const harness = createDomHarness();
  await withDom(harness, async () => {
    installRuntimeMetrics({
      sourceSha256: "E".repeat(64),
      tokensSha256: "F".repeat(64),
    });
    installEngineBridge();
    const api = installShellApi();
    const result = await api.data.refresh();
    assert.equal(result.ok, false);
    assert.equal(result.status, "unavailable");
    assert.equal(result.error, "live-data-unavailable");
    assert.equal(api.observability.snapshot().commandSummary.counts["data.reload"], 1);
  });
});

const started = performance.now();
const results = [];
for (const item of tests) {
  const testStarted = performance.now();
  try {
    const detail = await item.fn() || {};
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
