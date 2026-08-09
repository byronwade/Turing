export const TEST_CATEGORY_ORDER = ["performance", "security", "ui", "other"];

export function resultTextFor(result) {
  if (!result) return "not run";
  const status = result.status || "unknown";
  const duration = Number(result.duration_ms);
  const base = Number.isFinite(duration) ? `${status} - ${duration}ms` : status;
  const sourceStatus = result.source_status;
  if (sourceStatus === "stale") return `${base} - stale source`;
  if (sourceStatus === "unknown") return `${base} - source unknown`;
  return base;
}

function compactMs(value) {
  const ms = Number(value);
  if (!Number.isFinite(ms)) return null;
  if (ms >= 1000) return `${Number((ms / 1000).toFixed(ms >= 10000 ? 0 : 1))}s`;
  return `${Math.round(ms)}ms`;
}

export function metricBadgesFor(result) {
  const metrics = result?.metrics || null;
  if (!metrics) return [];
  if (metrics.kind === "shell-real-tabs") {
    return [
      Number.isFinite(Number(metrics.created)) && Number.isFinite(Number(metrics.count)) ? `${Number(metrics.created)}/${Number(metrics.count)} shell tabs` : null,
      Number.isFinite(Number(metrics.visibleTabCount)) ? `${Number(metrics.visibleTabCount)} visible` : null,
      Number.isFinite(Number(metrics.renderedTabChips)) ? `${Number(metrics.renderedTabChips)} rendered` : null,
      compactMs(metrics.openMs) ? `open ${compactMs(metrics.openMs)}` : null,
      Number.isFinite(Number(metrics.browserAttachedLoads)) ? `${Number(metrics.browserAttachedLoads)} attached` : null,
      Number.isFinite(Number(metrics.loadStartCommands)) ? `${Number(metrics.loadStartCommands)} load starts` : null,
      metrics.commandMode ? `api ${metrics.commandMode}` : null,
    ].filter(Boolean);
  }
  if (metrics.kind !== "real-tabs") return [];
  return [
    Number.isFinite(Number(metrics.contexts)) ? `${Number(metrics.contexts)} contexts` : null,
    Number.isFinite(Number(metrics.ok)) && Number.isFinite(Number(metrics.count)) ? `${Number(metrics.ok)}/${Number(metrics.count)} ok` : null,
    compactMs(metrics.p95Ms) ? `p95 ${compactMs(metrics.p95Ms)}` : null,
    compactMs(metrics.totalMs) ? `total ${compactMs(metrics.totalMs)}` : null,
    metrics.profile ? `profile ${metrics.profile}` : null,
  ].filter(Boolean);
}

export function createTestRunAction(kind, value = null) {
  if (kind === "all") return { type: "tests.run-all", payload: {} };
  if (kind === "category" && value) return { type: "tests.run-category", payload: { category: String(value) } };
  if (kind === "test" && value) return { type: "tests.run", payload: { id: String(value) } };
  return null;
}

export function summarizeTestReport(report) {
  const summary = report?.summary || null;
  const freshness = report?.source_freshness || null;
  if (!summary) {
    return {
      total: 0,
      passed: 0,
      failed: 0,
      skipped: 0,
      durationMs: 0,
      sourceFreshness: null,
      text: "none",
    };
  }
  const total = Number(summary.total || 0);
  const passed = Number(summary.passed || 0);
  const failed = Number(summary.failed || 0);
  const skipped = Number(summary.skipped || 0);
  const durationMs = Number(summary.duration_ms || 0);
  return {
    total,
    passed,
    failed,
    skipped,
    durationMs,
    sourceFreshness: freshness,
    text: `${passed}/${total} passed`,
  };
}

export function summarizeTestRows(rows = []) {
  let passed = 0;
  let failed = 0;
  let skipped = 0;
  let notRun = 0;
  let durationMs = 0;
  for (const row of rows) {
    if (row.status === "passed") passed += 1;
    else if (row.status === "failed") failed += 1;
    else if (row.status === "skipped") skipped += 1;
    else notRun += 1;
    if (Number.isFinite(row.durationMs)) durationMs += row.durationMs;
  }
  const summary = {
    total: rows.length,
    passed,
    failed,
    skipped,
    notRun,
    durationMs: Number(durationMs.toFixed(1)),
  };
  summary.text = `${summary.passed}/${summary.total} passed`;
  summary.detail = [
    failed ? `${failed} failed` : "",
    skipped ? `${skipped} skipped` : "",
    notRun ? `${notRun} not run` : "",
  ].filter(Boolean).join(", ");
  return summary;
}

export function buildResultIndex(results = []) {
  return new Map(results.map((item) => [item.id, item]));
}

export function categoryLabel(category) {
  const key = category || "other";
  return key.charAt(0).toUpperCase() + key.slice(1);
}

export function categoryIconName(category) {
  if (category === "security") return "shield";
  if (category === "performance") return "gauge";
  return "check";
}

export function buildDeveloperTestPanel(shellData, options = {}) {
  const tests = shellData?.developer?.test_catalog || [];
  const report = shellData?.developer?.test_results || null;
  const results = report?.results || [];
  const resultById = buildResultIndex(results);
  const groups = new Map();

  for (const item of tests) {
    if (!item || !item.id) continue;
    const category = item.category || "other";
    let group = groups.get(category);
    if (!group) {
      group = [];
      groups.set(category, group);
    }
    const result = resultById.get(item.id);
    const durationMs = Number(result?.duration_ms);
    group.push({
      ...item,
      category,
      result: result || null,
      runAction: createTestRunAction("test", item.id),
      statusText: resultTextFor(result),
      status: result?.status || "not-run",
      metricBadges: metricBadgesFor(result),
      durationMs: Number.isFinite(durationMs) ? durationMs : null,
      sourceStatus: result?.source_status || "unknown",
    });
  }

  const orderedCategories = [
    ...TEST_CATEGORY_ORDER.filter((category) => groups.has(category)),
    ...[...groups.keys()].filter((category) => !TEST_CATEGORY_ORDER.includes(category)).sort(),
  ];
  const categories = orderedCategories.map((category) => ({
    id: category,
    label: categoryLabel(category),
    icon: categoryIconName(category),
    runAction: createTestRunAction("category", category),
    tests: groups.get(category),
  }));
  for (const category of categories) {
    category.summary = summarizeTestRows(category.tests);
  }
  const summary = summarizeTestReport(report);
  const locked = !options.devmode;

  return {
    updated: shellData?.updated || "loading",
    latestRunLabel: report?.updated ? `Updated ${report.updated}` : "Run npm run test:catalog --prefix apps/nova-shell to populate live results.",
    tests,
    report,
    summary,
    runAllAction: createTestRunAction("all"),
    locked,
    categories,
    visibleCategories: locked ? [] : categories,
    empty: tests.length === 0,
  };
}
