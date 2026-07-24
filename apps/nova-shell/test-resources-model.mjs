import assert from "node:assert/strict";
import { performance } from "node:perf_hooks";
import {
  DEFAULT_RESOURCE_ROWS,
  buildResourceCommand,
  buildResourceTruthView,
  normalizeResourceRow,
  toggleResourceFreezeState,
} from "./src/resources-model.js";

const tests = [];

function test(name, fn) {
  tests.push({ name, fn });
}

test("default resource view summarizes memory, states, and selected owner", () => {
  const view = buildResourceTruthView(DEFAULT_RESOURCE_ROWS, { selectedIndex: 99 });
  assert.equal(view.totalRows, 8);
  assert.equal(view.selectedIndex, 7);
  assert.equal(view.totalMemory, 1320);
  assert.equal(view.frozenOwners, 1);
  assert.equal(view.protectedOwners, 2);
  assert.equal(view.agentOwners, 1);
  assert.equal(view.memoryGbLabel, "1.3 GB attributed");
  assert.equal(view.footerLabel, "8 owners - 1.3 GB attributed - 1 frozen - 2 protected");
});

test("resource rows normalize hostile or sparse inputs", () => {
  const row = normalizeResourceRow({
    own: "x".repeat(200),
    mem: -10,
    cpu: "bad",
    gpu: 2.4,
    prot: ["audio", "", null, "form", "extra", "ignored"],
  });
  assert.equal(row.own.length, 120);
  assert.equal(row.mem, 0);
  assert.equal(row.cpu, 0);
  assert.equal(row.gpu, 2);
  assert.deepEqual(row.prot, ["audio", "form", "extra", "ignored"]);
});

test("freeze toggles preserve protected rows and explain changes", () => {
  const protectedResult = toggleResourceFreezeState(DEFAULT_RESOURCE_ROWS, 0);
  assert.equal(protectedResult.changed, false);
  assert.equal(protectedResult.reason, "protected:unsaved form");

  const frozen = toggleResourceFreezeState(DEFAULT_RESOURCE_ROWS, 1);
  assert.equal(frozen.changed, true);
  assert.equal(frozen.reason, "frozen");
  assert.equal(frozen.row.st, "frozen");
  assert.match(frozen.row.why, /saves 132 MB/);

  const awake = toggleResourceFreezeState(frozen.rows, 1);
  assert.equal(awake.changed, true);
  assert.equal(awake.reason, "active");
  assert.equal(awake.row.why, null);
});

test("resource commands keep host payloads metadata-only", () => {
  const command = buildResourceCommand("toggleFreeze", {
    id: "work-mercury",
    index: 1,
    owner: "Work - mercury.com",
    state: "frozen",
    changed: true,
    reason: "frozen",
  });
  assert.deepEqual(command, {
    commandType: "resources.freeze.toggle",
    payload: {
      action: "toggleFreeze",
      id: "work-mercury",
      index: 1,
      owner: "Work - mercury.com",
      state: "frozen",
      changed: true,
      reason: "frozen",
    },
  });
  assert.equal(buildResourceCommand("freezeIdle", { totalMemory: 1320, owners: 8 }).commandType, "resources.freeze-idle");
  assert.equal(buildResourceCommand("select").commandType, "resources.owner.select");
});

test("large resource ownership lists stay bounded", () => {
  const rows = Array.from({ length: 25000 }, (_, i) => ({
    id: `r-${i}`,
    own: `Workspace ${i % 9} - site-${i}.com`,
    kind: i % 13 === 0 ? "agent" : "tab",
    mem: 40 + (i % 600),
    cpu: i % 17,
    gpu: i % 5,
    net: i % 4 ? "-" : "0.2 KB/s",
    st: i % 11 === 0 ? "frozen" : "active",
    prot: i % 101 === 0 ? ["audio playing"] : [],
  }));
  const started = performance.now();
  const view = buildResourceTruthView(rows, { rowLimit: 160, selectedIndex: 24000 });
  const duration = performance.now() - started;
  assert.equal(view.totalRows, 25000);
  assert.equal(view.renderedRows, 160);
  assert.equal(view.truncated, true);
  assert.equal(view.selected.id, "r-24000");
  assert.ok(view.frozenOwners > 2000);
  assert.ok(duration < 45, `expected <=45ms, got ${duration.toFixed(3)}ms`);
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
