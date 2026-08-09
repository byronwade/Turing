import assert from "node:assert/strict";
import { performance } from "node:perf_hooks";
import {
  buildFindTextView,
  escapeFindQuery,
  findStatusText,
  stepFindIndex,
} from "./src/find-model.js";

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

test("find query escaping treats regex characters as literal text", () => {
  assert.equal(escapeFindQuery("a+b? [x]"), "a\\+b\\? \\[x\\]");
  const view = buildFindTextView("alpha a+b? [x] ALPHA a-b", "a+b? [x]");
  assert.equal(view.matchCount, 1);
  assert.equal(view.renderedCount, 1);
  assert.equal(view.matches[0].preview.includes("a+b? [x]"), true);
});

test("find matching is case-insensitive and exposes stable status text", () => {
  const view = buildFindTextView("Alpha beta alpha BETA", "alpha");
  assert.equal(view.matchCount, 2);
  assert.equal(view.renderedCount, 2);
  assert.equal(view.selectedIndex, 1);
  assert.equal(findStatusText("alpha", view.selectedIndex, view.renderedCount, view.truncated), "1/2");
  assert.equal(findStatusText("", 1, 2), "");
  assert.equal(findStatusText("missing", 0, 0), "0/0");
});

test("find navigation wraps forward and backward", () => {
  assert.equal(stepFindIndex(1, 3, 1), 2);
  assert.equal(stepFindIndex(3, 3, 1), 1);
  assert.equal(stepFindIndex(1, 3, -1), 3);
  assert.equal(stepFindIndex(0, 3, 1), 2);
  assert.equal(stepFindIndex(1, 0, 1), 0);
});

test("large find views stay bounded while reporting truncation", () => {
  const text = Array.from({ length: 12000 }, (_, index) => (
    index % 3 === 0 ? "needle" : "haystack"
  )).join(" ");
  const { value: view, ms } = measure("buildFindTextView(large text)", () => buildFindTextView(text, "needle", {
    matchLimit: 120,
    textLimit: 100000,
  }), 8);
  assert.ok(view.matchCount > 120);
  assert.equal(view.renderedCount, 120);
  assert.equal(view.truncated, true);
  assert.equal(findStatusText("needle", 1, view.renderedCount, view.truncated), "1/120+");
  return { ms };
});

const started = performance.now();
const results = [];
for (const item of tests) {
  const testStarted = performance.now();
  try {
    const extra = item.fn() || {};
    results.push({
      name: item.name,
      status: "passed",
      duration_ms: Number((performance.now() - testStarted).toFixed(3)),
      ...extra,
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

if (failed.length) process.exit(1);
