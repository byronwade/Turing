import assert from "node:assert/strict";
import { performance } from "node:perf_hooks";
import { installEngineBridge } from "./src/engine-bridge.js";
import { installRuntimeMetrics } from "./src/runtime-metrics.js";
import { installShellApi } from "./src/shell-api.js";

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

function createDomHarness(href = "file:///nova.html") {
  const listeners = new Map();
  const documentElement = { dataset: {} };
  return {
    window: {
      location: { href },
      __TURING_BOOT_T0__: performance.now() - 3,
      addEventListener(type, handler) {
        const next = listeners.get(type) || [];
        next.push(handler);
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

function withDom(harness, fn) {
  const previousWindow = globalThis.window;
  const previousDocument = globalThis.document;
  try {
    globalThis.window = harness.window;
    globalThis.document = harness.document;
    return fn();
  } finally {
    globalThis.window = previousWindow;
    globalThis.document = previousDocument;
  }
}

test("shell API covers library, tests, and observability command families", () => {
  const harness = createDomHarness();
  withDom(harness, () => {
    installRuntimeMetrics({
      sourceSha256: "B".repeat(64),
      tokensSha256: "C".repeat(64),
    });
    installEngineBridge();
    const api = installShellApi();
    assert.equal(Object.isFrozen(api.library), true);
    assert.equal(Object.isFrozen(api.library.reading), true);
    assert.equal(api.library.reading.save({ id: 1, url: "secret.example/path", title: "Private title" }), true);
    assert.equal(api.library.reading.open(), true);
    assert.equal(api.library.bookmarks.toggle({ id: 1, url: "secret.example/path", title: "Private title" }), true);
    assert.equal(api.library.downloads.start({ id: "dl-safe", name: "large.zip", origin: "example.com" }), true);
    assert.equal(api.library.downloads.pause("large.zip"), true);
    assert.equal(api.library.downloads.resume("large.zip"), true);
    assert.equal(api.library.downloads.cancel("large.zip"), true);
    assert.equal(api.library.downloads.retry("large.zip"), true);
    assert.equal(api.library.downloads.show("large.zip"), true);
    assert.equal(api.library.downloads.remove("invoice.pdf"), true);
    assert.equal(api.library.downloads.clear(), true);
    assert.equal(api.library.workspace.export({ tabs: true, vault: false }), true);
    assert.equal(api.tests.runAll(), true);
    assert.equal(api.tests.run("shell-contracts"), true);
    assert.equal(api.tests.runCategory("performance"), true);
    assert.equal(api.observability.mark("library-filter", 1.25, { category: "performance" }), true);
    const snapshot = api.snapshot();
    assert.ok(snapshot.engine.supportedTypes.includes("library.bookmark.toggle"));
    assert.ok(snapshot.engine.supportedTypes.includes("tests.run-all"));
    assert.ok(snapshot.engine.supportedTypes.includes("tests.run-category"));
    assert.ok(snapshot.engine.supportedTypes.includes("observability.mark"));
    assert.equal(snapshot.observability.commandSummary.counts["library.download.start"], 1);
    assert.equal(snapshot.observability.commandSummary.counts["library.download.resume"], 1);
    assert.equal(snapshot.observability.commandSummary.counts["library.reading.save"], 1);
    assert.equal(snapshot.observability.commandSummary.counts["tests.run-all"], 1);
    assert.equal(snapshot.observability.commandSummary.counts["tests.run-category"], 1);
    assert.equal(snapshot.observability.featureTimings[0].name, "library-filter");
  });
});

test("shell API drives mounted stateful navigation before command fallback", () => {
  const harness = createDomHarness();
  withDom(harness, () => {
    installRuntimeMetrics({
      sourceSha256: "1".repeat(64),
      tokensSha256: "2".repeat(64),
    });
    installEngineBridge();
    const calls = [];
    harness.window.__TURING_UI_ACTIONS__ = {
      navigate(query) { calls.push(["navigate", query]); return true; },
      back() { calls.push(["back"]); return true; },
      forward() { calls.push(["forward"]); return true; },
      reload(id) { calls.push(["reload", id]); return true; },
      openTab(url) { calls.push(["openTab", url]); return true; },
      newTab() { calls.push(["newTab"]); return true; },
      closeTab(id) { calls.push(["closeTab", id]); return true; },
      duplicateTab(id) { calls.push(["duplicateTab", id]); return true; },
      reopenClosed(index) { calls.push(["reopenClosed", index]); return true; },
      snapshot() { return { activeId: 7, tabCount: 2 }; },
    };
    const api = installShellApi();
    assert.equal(api.navigation.navigate("https://example.com"), true);
    assert.equal(api.navigation.back(), true);
    assert.equal(api.navigation.forward(), true);
    assert.equal(api.navigation.reload(7), true);
    assert.equal(api.tabs.create(null, "https://example.org"), true);
    assert.equal(api.tabs.create(), true);
    assert.equal(api.tabs.close(7), true);
    assert.equal(api.tabs.duplicate(7), true);
    assert.equal(api.tabs.reopenClosed(0), true);
    assert.deepEqual(calls, [
      ["navigate", "https://example.com"],
      ["back"],
      ["forward"],
      ["reload", 7],
      ["openTab", "https://example.org"],
      ["newTab"],
      ["closeTab", 7],
      ["duplicateTab", 7],
      ["reopenClosed", 0],
    ]);
    assert.equal(api.snapshot().shell.tabCount, 2);
    assert.equal(api.observability.snapshot().commandSummary.total, 0);
    assert.equal(api.navigation.navigate("https://fallback.example", { stateful: false }), true);
    assert.equal(api.observability.snapshot().commandSummary.counts["navigation.navigate"], 1);
  });
});

test("observability records command totals and bounded recent events without raw payloads", () => {
  const harness = createDomHarness();
  withDom(harness, () => {
    installRuntimeMetrics({
      sourceSha256: "D".repeat(64),
      tokensSha256: "E".repeat(64),
    });
    installEngineBridge();
    const api = installShellApi();
    const { ms } = measure("dispatch 500 typed API commands", () => {
      for (let index = 0; index < 500; index += 1) {
        const id = index % 240;
        api.tabs.activate(id, `private-${index}.example/account`);
        api.navigation.reload(id, `private-${index}.example/account`);
      }
    }, 25);
    const observation = api.observability.snapshot();
    assert.equal(observation.commandSummary.total, 1000);
    assert.equal(observation.commandSummary.counts["tabs.activate"], 500);
    assert.equal(observation.commandSummary.counts["navigation.reload"], 500);
    assert.equal(observation.commandSummary.recent.length, 32);
    assert.ok(observation.commandSummary.recent.every((event) => event.type && event.payloadBytes > 0));
    const serializedObservation = JSON.stringify(observation.commandSummary);
    assert.equal(serializedObservation.includes("private-499.example"), false);
    assert.equal(serializedObservation.includes("account"), false);
    return { dispatch_ms: ms };
  });
});

test("observability bounds feature timings and ignores invalid timings", () => {
  const harness = createDomHarness();
  withDom(harness, () => {
    installRuntimeMetrics({
      sourceSha256: "F".repeat(64),
      tokensSha256: "0".repeat(64),
    });
    installEngineBridge();
    const api = installShellApi();
    assert.equal(api.observability.mark("bad", -1, { category: "performance" }), true);
    for (let index = 0; index < 160; index += 1) {
      assert.equal(api.observability.mark(`render-${index}`, index / 10, { category: "ui" }), true);
    }
    const snapshot = api.observability.snapshot();
    assert.equal(snapshot.featureTimings.length, 32);
    assert.equal(snapshot.featureTimings[31].name, "render-159");
    assert.equal(snapshot.featureTimings.some((timing) => timing.name === "bad"), false);
    assert.equal(snapshot.commandSummary.counts["observability.mark"], 161);
  });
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
