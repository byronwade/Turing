import assert from "node:assert/strict";
import { performance } from "node:perf_hooks";
import {
  TEST_CATEGORY_ORDER,
  buildDeveloperTestPanel,
  buildResultIndex,
  categoryIconName,
  createTestRunAction,
  metricBadgesFor,
  resultTextFor,
  summarizeTestReport,
  summarizeTestRows,
} from "./src/developer-test-model.js";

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

const sampleShellData = {
  updated: "2026-07-22T00:00:00Z",
  developer: {
    test_catalog: [
      { id: "security-a", category: "security", label: "Security A", command: "npm run a", target: "security target" },
      { id: "perf-a", category: "performance", label: "Perf A", command: "npm run p", target: "perf target" },
      { id: "real-tabs-240", category: "performance", label: "240 real tabs", command: "npm run stress", target: "real tab target" },
      { id: "shell-real-tabs-240", category: "performance", label: "240 shell real tabs", command: "npm run shell-stress", target: "shell real tab target" },
      { id: "ui-a", category: "ui", label: "UI A", command: "npm run u", target: "ui target" },
      { id: "unknown-a", category: "network", label: "Network A", command: "npm run n", target: "network target" },
      { id: "other-a", label: "Other A", command: "npm run o", target: "other target" },
    ],
    test_results: {
      updated: "2026-07-22T14:14:33.381Z",
      summary: { total: 6, passed: 4, failed: 1, skipped: 1, duration_ms: 1234 },
      results: [
        { id: "security-a", status: "passed", duration_ms: 12, source_status: "current" },
        { id: "perf-a", status: "failed", duration_ms: 34, source_status: "stale" },
        {
          id: "real-tabs-240",
          status: "passed",
          duration_ms: 119794,
          source_status: "current",
          metrics: {
            kind: "real-tabs",
            count: 240,
            contexts: 240,
            ok: 240,
            failed: 0,
            totalMs: 119794,
            p95Ms: 925,
            mode: "open",
            profile: "fast",
          },
        },
        {
          id: "shell-real-tabs-240",
          status: "passed",
          duration_ms: 812,
          source_status: "current",
          metrics: {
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
            loadStartCommands: 240,
            commandMode: "bulk",
          },
        },
        { id: "ui-a", status: "skipped", duration_ms: 0, source_status: "unknown" },
      ],
    },
  },
};

test("developer panel keeps locked mode separate from computed catalog data", () => {
  const panel = buildDeveloperTestPanel(sampleShellData, { devmode: false });
  assert.equal(panel.locked, true);
  assert.equal(panel.visibleCategories.length, 0);
  assert.equal(panel.categories.length, 5);
  assert.equal(panel.summary.text, "4/6 passed");
  assert.equal(panel.updated, "2026-07-22T00:00:00Z");
  assert.equal(panel.latestRunLabel, "Updated 2026-07-22T14:14:33.381Z");
  assert.deepEqual(panel.runAllAction, { type: "tests.run-all", payload: {} });
});

test("developer panel orders canonical categories first and appends unknown categories", () => {
  const panel = buildDeveloperTestPanel(sampleShellData, { devmode: true });
  assert.deepEqual(panel.visibleCategories.map((category) => category.id), [
    "performance",
    "security",
    "ui",
    "other",
    "network",
  ]);
  assert.deepEqual(TEST_CATEGORY_ORDER, ["performance", "security", "ui", "other"]);
  assert.equal(panel.visibleCategories[0].icon, "gauge");
  assert.equal(panel.visibleCategories[1].icon, "shield");
  assert.equal(panel.visibleCategories[2].icon, "check");
  assert.deepEqual(panel.visibleCategories[0].runAction, { type: "tests.run-category", payload: { category: "performance" } });
  assert.equal(panel.visibleCategories[0].summary.text, "2/3 passed");
  assert.equal(panel.visibleCategories[0].summary.detail, "1 failed");
  assert.equal(panel.visibleCategories[3].summary.detail, "1 not run");
});

test("developer panel merges result rows without losing not-run tests", () => {
  const panel = buildDeveloperTestPanel(sampleShellData, { devmode: true });
  const allRows = panel.visibleCategories.flatMap((category) => category.tests);
  assert.equal(allRows.find((item) => item.id === "security-a").statusText, "passed - 12ms");
  assert.equal(allRows.find((item) => item.id === "perf-a").statusText, "failed - 34ms - stale source");
  assert.deepEqual(allRows.find((item) => item.id === "real-tabs-240").metricBadges, [
    "240 contexts",
    "240/240 ok",
    "p95 925ms",
    "total 120s",
    "profile fast",
  ]);
  assert.deepEqual(allRows.find((item) => item.id === "shell-real-tabs-240").metricBadges, [
    "240/240 shell tabs",
    "24 visible",
    "24 rendered",
    "open 18ms",
    "3 attached",
    "240 load starts",
    "api bulk",
  ]);
  assert.equal(allRows.find((item) => item.id === "ui-a").statusText, "skipped - 0ms - source unknown");
  assert.equal(allRows.find((item) => item.id === "other-a").statusText, "not run");
  assert.deepEqual(allRows.find((item) => item.id === "security-a").runAction, { type: "tests.run", payload: { id: "security-a" } });
  assert.equal(resultTextFor({ status: "passed" }), "passed");
  assert.equal(resultTextFor({ status: "passed", duration_ms: 1, source_status: "stale" }), "passed - 1ms - stale source");
  assert.equal(categoryIconName("unknown"), "check");
  assert.deepEqual(createTestRunAction("all"), { type: "tests.run-all", payload: {} });
  assert.deepEqual(createTestRunAction("category", "ui"), { type: "tests.run-category", payload: { category: "ui" } });
  assert.deepEqual(createTestRunAction("test", "model-core"), { type: "tests.run", payload: { id: "model-core" } });
  assert.deepEqual(metricBadgesFor(allRows.find((item) => item.id === "real-tabs-240").result), [
    "240 contexts",
    "240/240 ok",
    "p95 925ms",
    "total 120s",
    "profile fast",
  ]);
  assert.deepEqual(metricBadgesFor(allRows.find((item) => item.id === "shell-real-tabs-240").result), [
    "240/240 shell tabs",
    "24 visible",
    "24 rendered",
    "open 18ms",
    "3 attached",
    "240 load starts",
    "api bulk",
  ]);
  assert.equal(createTestRunAction("category"), null);
});

test("empty data produces stable loading and none labels", () => {
  const panel = buildDeveloperTestPanel(null, { devmode: true });
  const summary = summarizeTestReport(null);
  assert.equal(panel.empty, true);
  assert.equal(panel.updated, "loading");
  assert.equal(panel.visibleCategories.length, 0);
  assert.equal(panel.latestRunLabel, "Run npm run test:catalog --prefix apps/nova-shell to populate live results.");
  assert.equal(summary.text, "none");
  assert.equal(summarizeTestRows([]).text, "0/0 passed");
});

test("large catalogs and result indexes stay bounded for developer settings", () => {
  const categories = ["performance", "security", "ui", "other", "network", "compat"];
  const catalog = Array.from({ length: 5000 }, (_, index) => ({
    id: `test-${index}`,
    category: categories[index % categories.length],
    label: `Test ${index}`,
    command: `node test-${index}.mjs`,
    target: `target ${index}`,
  }));
  const results = Array.from({ length: 3500 }, (_, index) => ({
    id: `test-${index}`,
    status: index % 17 === 0 ? "failed" : "passed",
    duration_ms: index % 250,
  }));
  const shellData = {
    updated: "2026-07-22T00:00:00Z",
    developer: {
      test_catalog: catalog,
      test_results: {
        updated: "2026-07-22T14:14:33.381Z",
        summary: { total: 5000, passed: 3294, failed: 206, skipped: 1500, duration_ms: 9000 },
        results,
      },
    },
  };
  const { value: index, ms: indexMs } = measure("buildResultIndex(3500)", () => buildResultIndex(results), 8);
  assert.equal(index.size, 3500);
  const { value: panel, ms: panelMs } = measure("buildDeveloperTestPanel(5000)", () => buildDeveloperTestPanel(shellData, { devmode: true }), 18);
  assert.equal(panel.summary.text, "3294/5000 passed");
  assert.equal(panel.visibleCategories.reduce((sum, category) => sum + category.tests.length, 0), 5000);
  assert.equal(panel.visibleCategories[0].id, "performance");
  assert.equal(panel.visibleCategories.at(-1).id, "network");
  assert.equal(panel.visibleCategories.find((category) => category.id === "performance").tests[0].statusText, "failed - 0ms");
  assert.equal(panel.visibleCategories.find((category) => category.id === "compat").tests.at(-1).statusText, "not run");
  return { index_ms: indexMs, panel_ms: panelMs };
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
