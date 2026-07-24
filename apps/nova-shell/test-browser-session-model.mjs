import assert from "node:assert/strict";
import { performance } from "node:perf_hooks";
import {
  buildBrowserLoadCommand,
  buildBrowserSessionView,
  buildBrowserSurfaceCommand,
  buildNavigationLoadPatch,
  buildRealTabStressPlan,
  applyBrowserLoadAction,
  normalizeBrowserAddress,
  resolveBrowserLoadTarget,
  statusForBrowserLoadAction,
  updateTabLoadStatus,
} from "./src/browser-session-model.js";
import { measureShellLoadDispatch, shellLoadDispatchBudgetMs } from "./src/load-performance.js";
import { createRuntimeTabs } from "./src/tab-model.js";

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

test("browser addresses normalize into display and load URLs", () => {
  assert.deepEqual(normalizeBrowserAddress("nova://newtab"), {
    displayUrl: "nova://newtab",
    href: "nova://newtab",
    origin: "nova:",
    internal: true,
  });
  assert.equal(normalizeBrowserAddress("example.com/docs").href, "https://example.com/docs");
  assert.equal(normalizeBrowserAddress("https://github.com/openai/codex?tab=readme").displayUrl, "github.com/openai/codex?tab=readme");
  assert.equal(normalizeBrowserAddress("https://example.com/a\"b").href, "https://example.com/a%22b");
});

test("load targets separate internal, live frame, embed, and native-required pages", () => {
  assert.equal(resolveBrowserLoadTarget("nova://private").mode, "internal");
  const wiki = resolveBrowserLoadTarget("wikipedia.org");
  assert.equal(wiki.mode, "live-frame");
  assert.equal(wiki.renderHref, "https://en.wikipedia.org/wiki/Web_browser");
  assert.equal(resolveBrowserLoadTarget("example.com", { liveFrameHosts: { "example.com": 1 } }).mode, "live-frame");
  assert.equal(resolveBrowserLoadTarget("example.com", { liveFrameHosts: ["example.com"] }).mode, "live-frame");
  const youtube = resolveBrowserLoadTarget("youtube.com/watch?v=jfKfPfyJRdk");
  assert.equal(youtube.mode, "live-embed");
  assert.equal(youtube.renderHref, "https://www.youtube-nocookie.com/embed/jfKfPfyJRdk?autoplay=0");
  const github = resolveBrowserLoadTarget("github.com/openai/codex");
  assert.equal(github.mode, "native-required");
  assert.equal(github.actualNetwork, true);
  assert.equal(github.renderHref, null);
  assert.equal(github.stressEligible, true);
  const linear = resolveBrowserLoadTarget("linear.app/nova/team");
  assert.equal(linear.mode, "native-required");
  assert.equal(linear.renderHref, null);
  const nativeRequired = resolveBrowserLoadTarget("github.com/openai/codex", { liveFrameHosts: ["example.com"] });
  assert.equal(nativeRequired.mode, "native-required");
  assert.equal(nativeRequired.actualNetwork, true);
  assert.equal(nativeRequired.renderHref, null);
});

test("blocked Shield targets never attach a browser surface", () => {
  const blocked = resolveBrowserLoadTarget("https://doubleclick.net/pagead/ad.js", {
    adblock: { enabled: true, siteLevel: "standard" },
  });
  assert.equal(blocked.mode, "blocked");
  assert.equal(blocked.actualNetwork, false);
  assert.equal(blocked.internal, true);
  assert.equal(blocked.blockedCategory, "ads");

  const patch = buildNavigationLoadPatch({ kind: "url", url: "https://doubleclick.net/pagead/ad.js" }, {
    adblock: { enabled: true, siteLevel: "standard" },
  });
  assert.equal(patch.loadMode, "blocked");
  assert.equal(patch.actualNetwork, false);
  assert.equal(patch.status, "error");

  const view = buildBrowserSessionView({
    tabs: [{ id: 1, title: "ad", url: "doubleclick.net/pagead/ad.js", ...patch }],
    activeTabId: 1,
  });
  assert.equal(view.activeLoads, 0);
  assert.equal(view.actualNetworkTabs, 0);
  assert.equal(view.rows[0].attachSurface, false);
});

test("navigation patches carry browser load metadata", () => {
  const patch = buildNavigationLoadPatch({
    kind: "search",
    url: "google.com/search?q=browser%20performance",
  });
  assert.equal(patch.browserHref, "https://google.com/search?q=browser%20performance");
  assert.equal(patch.browserOrigin, "google.com");
  assert.equal(patch.status, "loading");
  assert.equal(patch.lastNavigationKind, "search");
});

test("session view attaches only a bounded number of browser surfaces", () => {
  const tabs = createRuntimeTabs(undefined, 240).map((tab, index) => ({
    ...tab,
    status: index % 31 === 0 ? "loading" : tab.status,
  }));
  const { value: view, ms } = measure("buildBrowserSessionView(240 tabs)", () => buildBrowserSessionView({
    tabs,
    activeTabId: tabs[120].id,
    maxActiveLoads: 3,
  }), 4);
  assert.equal(view.totalTabs, 240);
  assert.equal(view.activeLoads, 3);
  assert.ok(view.suspendedTabs > 200);
  assert.ok(view.totalExternalTabs > 200);
  assert.ok(view.rows.some((row) => row.id === tabs[120].id && row.attachSurface));
  return { ms };
});

test("load status updates are scoped and reject unknown states", () => {
  const tabs = [{ id: 1, status: "loading" }, { id: 2, status: "loading" }];
  const done = updateTabLoadStatus(tabs, 2, "complete", { loadMs: 128 });
  assert.equal(done[0], tabs[0]);
  assert.equal(done[1].status, "complete");
  assert.equal(done[1].loadMs, 128);
  assert.equal(updateTabLoadStatus(tabs, 2, "executing"), tabs);
});

test("browser lifecycle actions map to tab load states", () => {
  assert.equal(statusForBrowserLoadAction("start"), "loading");
  assert.equal(statusForBrowserLoadAction("finish"), "complete");
  assert.equal(statusForBrowserLoadAction("fail"), "error");
  assert.equal(statusForBrowserLoadAction("suspend"), "suspended");
  assert.equal(statusForBrowserLoadAction("resume"), "loading");
  assert.equal(statusForBrowserLoadAction("unknown"), null);
  const tabs = [{ id: 1, status: "loading" }, { id: 2, status: "complete" }];
  assert.equal(applyBrowserLoadAction(tabs, 1, "finish", { loadMs: 31 })[0].status, "complete");
  assert.equal(applyBrowserLoadAction(tabs, 2, "suspend")[1].status, "suspended");
  assert.equal(applyBrowserLoadAction(tabs, 2, "unknown"), tabs);
});

test("browser load commands stay typed and metadata-only", () => {
  const command = buildBrowserLoadCommand("start", {
    tab: { id: 7, url: "https://example.com/docs" },
    detail: { lifecycle: "attached", status: "loading" },
  });
  assert.equal(command.commandType, "browser.load.start");
  assert.deepEqual(command.payload, {
    id: 7,
    href: "https://example.com/docs",
    origin: "example.com",
    mode: "live-frame",
    actual_network: true,
    lifecycle: "attached",
    status: "loading",
    duration_ms: undefined,
  });
});

test("shell load dispatch timing records stay below local budget", () => {
  const events = [];
  globalThis.__TURING_OBSERVABILITY__ = {
    recordFeatureTiming(name, durationMs, detail) {
      events.push({ name, durationMs, detail });
      return true;
    },
  };
  try {
    const { value: timing, ms } = measure("measureShellLoadDispatch", () => measureShellLoadDispatch("shell.load.dispatch.test", () => {
      const command = buildBrowserLoadCommand("start", {
        tab: { id: 11, url: "https://example.com/perf" },
        detail: { lifecycle: "attached", status: "loading" },
      });
      return command.payload.href;
    }), shellLoadDispatchBudgetMs());
    assert.equal(timing.value, "https://example.com/perf");
    assert.ok(timing.durationMs <= shellLoadDispatchBudgetMs(), `dispatch timing ${timing.durationMs}ms exceeded budget`);
    assert.equal(events.length, 1);
    assert.equal(events[0].name, "shell.load.dispatch.test");
    assert.equal(events[0].detail.category, "performance");
    assert.equal(events[0].detail.budgetMs, shellLoadDispatchBudgetMs());
    return { ms, dispatch_ms: timing.durationMs };
  } finally {
    delete globalThis.__TURING_OBSERVABILITY__;
  }
});

test("browser surface commands attach real pages without creating simulated surfaces", () => {
  const attach = buildBrowserSurfaceCommand("attach", {
    tab: { id: 7, url: "https://github.com/openai/codex" },
    target: resolveBrowserLoadTarget("https://github.com/openai/codex", { liveFrameHosts: ["example.com"] }),
    detail: {
      lifecycle: "attached",
      reason: "active-tab",
      forceReload: true,
      rect: { x: 0, y: 0, width: 1440, height: 900, units: "css-px", source: "content-viewport" },
    },
  });
  assert.equal(attach.commandType, "browser.surface.attach");
  assert.equal(attach.payload.href, "https://github.com/openai/codex");
  assert.equal(attach.payload.origin, "github.com");
  assert.equal(attach.payload.mode, "native-required");
  assert.equal(attach.payload.actual_network, true);
  assert.equal(attach.payload.lifecycle, "attached");
  assert.equal(attach.payload.reason, "active-tab");
  assert.equal(attach.payload.force_reload, true);
  assert.equal(attach.payload.rect.width, 1440);

  const detach = buildBrowserSurfaceCommand("detach", {
    tab: { id: 7, url: "https://github.com/openai/codex" },
    detail: { reason: "active-tab-change" },
  });
  assert.equal(detach.commandType, "browser.surface.detach");
  assert.equal(detach.payload.lifecycle, "detached");
  assert.equal(detach.payload.actual_network, true);
});

test("real tab stress plans use actual URLs instead of inert generated tabs", () => {
  const { value: plan, ms } = measure("buildRealTabStressPlan(240)", () => buildRealTabStressPlan({
    count: 240,
    maxConcurrent: 8,
    mode: "navigation",
  }), 6);
  assert.equal(plan.valid, true);
  assert.equal(plan.count, 240);
  assert.equal(plan.tabs.length, 240);
  assert.equal(plan.inertTabs, 0);
  assert.equal(plan.batches.length, 30);
  assert.ok(plan.tabs.every((tab) => tab.href.startsWith("https://")));
  assert.ok(plan.tabs.every((tab) => tab.operations.includes("reload")));
  return { ms };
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
