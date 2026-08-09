import assert from "node:assert/strict";
import { performance } from "node:perf_hooks";
import {
  calculateVirtualWindow,
  clampNumber,
  renderedWindowBudget,
  virtualSlice,
} from "./src/virtual-list-model.js";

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

test("virtual window clamps invalid input without throwing", () => {
  assert.equal(clampNumber("bad", 1, 5, 3), 3);
  const empty = calculateVirtualWindow({ scrollTop: -10, viewportHeight: -1, rowHeight: 0, count: -5 });
  assert.deepEqual(empty, { start: 0, end: 0, rendered: 0, pad: 0, before: 0, after: 0 });
});

test("virtual window renders only viewport plus overscan", () => {
  const state = calculateVirtualWindow({
    scrollTop: 520,
    viewportHeight: 520,
    rowHeight: 52,
    count: 1000,
    overscan: 6,
  });
  assert.equal(state.start, 4);
  assert.equal(state.end, 26);
  assert.equal(state.rendered, 22);
  assert.equal(state.pad, 52000);
  assert.equal(state.before, 208);
  assert.equal(state.after, 50648);
  assert.equal(renderedWindowBudget({ viewportHeight: 520, rowHeight: 52, overscan: 6 }), 23);
});

test("virtual slice returns the same logical rows as direct indexing", () => {
  const rows = Array.from({ length: 1000 }, (_, index) => ({ id: index }));
  const state = calculateVirtualWindow({ scrollTop: 2340, viewportHeight: 416, rowHeight: 52, count: rows.length, overscan: 4 });
  const sliced = virtualSlice(rows, state);
  assert.equal(sliced[0].id, state.start);
  assert.equal(sliced.at(-1).id, state.end - 1);
  assert.equal(sliced.length, state.rendered);
});

test("large virtual windows stay constant-time for 100000 rows", () => {
  const { value: state, ms: windowMs } = measure("calculateVirtualWindow(100000)", () => calculateVirtualWindow({
    scrollTop: 99_000 * 52,
    viewportHeight: 760,
    rowHeight: 52,
    count: 100_000,
    overscan: 8,
  }), 1);
  assert.ok(state.rendered <= renderedWindowBudget({ viewportHeight: 760, rowHeight: 52, overscan: 8 }));
  assert.equal(state.pad, 5_200_000);

  const rows = Array.from({ length: 100_000 }, (_, index) => index);
  const { value: sliced, ms: sliceMs } = measure("virtualSlice(100000)", () => virtualSlice(rows, state), 1);
  assert.equal(sliced.length, state.rendered);
  return { window_ms: windowMs, slice_ms: sliceMs };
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
