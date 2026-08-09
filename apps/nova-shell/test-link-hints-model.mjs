import assert from "node:assert/strict";
import { performance } from "node:perf_hooks";
import {
  buildLinkHintView,
  hintLabelForIndex,
  isHintCandidateVisible,
  nextHintTypedValue,
} from "./src/link-hints-model.js";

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

function candidate(id, overrides = {}) {
  return {
    id,
    rect: { left: id * 10, top: id * 4, right: id * 10 + 24, bottom: id * 4 + 20, width: 24, height: 20 },
    ...overrides,
  };
}

test("hint labels scale from single-key to multi-key labels deterministically", () => {
  assert.equal(hintLabelForIndex(0, 2, "as"), "a");
  assert.equal(hintLabelForIndex(1, 2, "as"), "s");
  assert.equal(hintLabelForIndex(0, 4, "as"), "aa");
  assert.equal(hintLabelForIndex(1, 4, "as"), "as");
  assert.equal(hintLabelForIndex(2, 4, "as"), "sa");
  assert.equal(hintLabelForIndex(4, 5, "as"), "saa");
});

test("visibility filtering rejects hidden, tiny, and offscreen candidates", () => {
  assert.equal(isHintCandidateVisible(candidate(1), { width: 300, height: 300 }), true);
  assert.equal(isHintCandidateVisible(candidate(2, { hidden: true }), { width: 300, height: 300 }), false);
  assert.equal(isHintCandidateVisible(candidate(3, { rect: { left: 0, top: 0, width: 4, height: 20 } }), { width: 300, height: 300 }), false);
  assert.equal(isHintCandidateVisible(candidate(4, { rect: { left: 400, top: 0, width: 24, height: 20 } }), { width: 300, height: 300 }), false);
});

test("hint views expose shown, prefix, exact, and truncation state", () => {
  const view = buildLinkHintView(
    [candidate(0), candidate(1), candidate(2), candidate(3)],
    { keys: "as", typed: "a", limit: 4, viewport: { width: 300, height: 300 } },
  );
  assert.deepEqual(view.hints.map((hint) => hint.k), ["aa", "as", "sa", "ss"]);
  assert.deepEqual(view.shown.map((hint) => hint.k), ["aa", "as"]);
  assert.equal(view.exact, null);
  assert.equal(view.hasPrefix, true);

  const exact = buildLinkHintView(
    [candidate(0), candidate(1), candidate(2), candidate(3)],
    { keys: "as", typed: "as", limit: 4, viewport: { width: 300, height: 300 } },
  );
  assert.equal(exact.exact.id, 1);
  assert.deepEqual(exact.shown.map((hint) => hint.k), ["as"]);
});

test("typed value updates normalize printable keys and backspace", () => {
  assert.equal(nextHintTypedValue("A", "s"), "as");
  assert.equal(nextHintTypedValue("as", "Backspace"), "a");
  assert.equal(nextHintTypedValue("as", "Shift"), "as");
  assert.equal(nextHintTypedValue("a s", "D"), "asd");
});

test("large hint views stay bounded for dense pages", () => {
  const candidates = Array.from({ length: 5000 }, (_, index) => candidate(index, {
    rect: { left: index % 1200, top: index % 760, right: (index % 1200) + 30, bottom: (index % 760) + 22, width: 30, height: 22 },
  }));
  const { value: view, ms } = measure("buildLinkHintView(5000 candidates)", () => buildLinkHintView(candidates, {
    typed: "",
    limit: 180,
    viewport: { width: 1440, height: 900 },
  }), 8);
  assert.equal(view.renderedCount, 180);
  assert.equal(view.truncated, true);
  assert.equal(view.hints[0].k.length, 3);
  assert.equal(view.hints[179].k.length, 3);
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
