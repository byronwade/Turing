import assert from "node:assert/strict";
import { performance } from "node:perf_hooks";
import {
  applyDownloadEvent,
  clearInactiveDownloads,
  createDownloadItem,
  downloadHostCommand,
  downloadPercent,
  formatDownloadBytes,
  normalizeDownloadRequest,
} from "./src/download-model.js";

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

test("download requests normalize URLs, names, origins, and progress labels", () => {
  const request = normalizeDownloadRequest({
    url: "example.com/files/report.pdf",
    totalBytes: 10 * 1024 * 1024,
    receivedBytes: 4 * 1024 * 1024,
    sourceTabId: "7",
  }, Date.parse("2026-07-23T12:00:00Z"));
  assert.equal(request.ok, true);
  assert.equal(request.url, "https://example.com/files/report.pdf");
  assert.equal(request.name, "report.pdf");
  assert.equal(request.origin, "example.com");
  assert.equal(request.sourceTabId, 7);
  assert.equal(formatDownloadBytes(request.receivedBytes, request.totalBytes), "4.0 MB of 10.0 MB");
  assert.equal(downloadPercent(request.receivedBytes, request.totalBytes), 40);
});

test("dangerous download types are blocked before disk write by default", () => {
  const blocked = createDownloadItem({
    url: "https://freebies.example/setup.exe",
    totalBytes: 7 * 1024 * 1024,
  }, "danger", Date.parse("2026-07-23T12:00:00Z"));
  assert.equal(blocked.ok, true);
  assert.equal(blocked.reason, "blocked");
  assert.equal(blocked.item.st, "blocked");
  assert.equal(blocked.item.blockedReason, "dangerous-file-type");

  const allowed = createDownloadItem({
    url: "https://vendor.example/setup.exe",
    allowDangerous: true,
  }, "allowed", Date.parse("2026-07-23T12:00:00Z"));
  assert.equal(allowed.item.st, "active");
});

test("download lifecycle events update progress, pause, resume, retry, complete, fail, cancel, and remove", () => {
  let state = applyDownloadEvent([], {
    action: "start",
    id: "dl-1",
    url: "https://example.com/archive.zip",
    totalBytes: 100,
    receivedBytes: 10,
    now: Date.parse("2026-07-23T12:00:00Z"),
  });
  assert.equal(state.changed, true);
  assert.equal(state.items[0].st, "active");
  assert.equal(state.items[0].pct, 10);

  state = applyDownloadEvent(state.items, { action: "progress", id: "dl-1", receivedBytes: 55, totalBytes: 100 });
  assert.equal(state.items[0].pct, 55);
  state = applyDownloadEvent(state.items, { action: "pause", id: "dl-1" });
  assert.equal(state.items[0].st, "paused");
  state = applyDownloadEvent(state.items, { action: "resume", id: "dl-1" });
  assert.equal(state.items[0].st, "active");
  state = applyDownloadEvent(state.items, { action: "complete", id: "dl-1", totalBytes: 100 });
  assert.equal(state.items[0].st, "done");
  assert.equal(state.items[0].pct, 100);

  state = applyDownloadEvent(state.items, {
    action: "start",
    id: "dl-2",
    url: "https://example.com/other.zip",
    totalBytes: 20,
  });
  state = applyDownloadEvent(state.items, { action: "fail", id: "dl-2", error: "network-reset" });
  assert.equal(state.items[0].st, "failed");
  state = applyDownloadEvent(state.items, { action: "retry", id: "dl-2" });
  assert.equal(state.items[0].st, "active");
  assert.equal(state.items[0].receivedBytes, 0);
  state = applyDownloadEvent(state.items, { action: "cancel", id: "dl-2" });
  assert.equal(state.items[0].st, "canceled");
  state = applyDownloadEvent(state.items, { action: "remove", id: "dl-2" });
  assert.equal(state.items.length, 1);
});

test("download host commands are metadata-only and bounded", () => {
  const created = createDownloadItem({
    url: "https://example.com/files/private-report.pdf?token=secret",
    suggestedName: "private-report.pdf",
    totalBytes: 1024,
    receivedBytes: 512,
    sourceTabId: 22,
    targetPath: "C:/Users/example/Downloads/private-report.pdf",
  }, "dl-secure", Date.parse("2026-07-23T12:00:00Z"));
  const command = downloadHostCommand("start", created.item);
  assert.equal(command.commandType, "library.download.start");
  assert.equal(command.payload.id, "dl-secure");
  assert.equal(command.payload.name, "private-report.pdf");
  assert.equal(command.payload.origin, "example.com");
  assert.equal(command.payload.percent, 50);
  assert.equal(command.payload.source_tab_id, 22);
  assert.equal(JSON.stringify(command.payload).includes("token=secret"), false);
  assert.equal(JSON.stringify(command.payload).includes("C:/Users/example"), false);
});

test("large download lifecycles stay bounded", () => {
  const { value: state, ms } = measure("applyDownloadEvent(5000)", () => {
    let items = [];
    for (let index = 0; index < 5000; index += 1) {
      items = applyDownloadEvent(items, {
        action: "start",
        id: `dl-${index}`,
        url: `https://cdn.example/files/asset-${index}.zip`,
        totalBytes: 1000,
        receivedBytes: index % 1000,
      }).items;
    }
    return applyDownloadEvent(items, { action: "progress", id: "dl-2500", receivedBytes: 999, totalBytes: 1000 });
  }, 120);
  assert.equal(state.changed, true);
  assert.equal(state.items.length, 5000);
  assert.equal(state.items.find((item) => item.id === "dl-2500").pct, 99);
  const retained = clearInactiveDownloads(state.items.map((item, index) => ({ ...item, st: index % 2 === 0 ? "done" : "active" })));
  assert.equal(retained.length, 2500);
  return { lifecycle_ms: ms };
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
