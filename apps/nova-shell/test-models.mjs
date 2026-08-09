import assert from "node:assert/strict";
import { performance } from "node:perf_hooks";
import {
  buildNavigationLoadPatch,
} from "./src/browser-session-model.js";
import {
  DEFAULT_BOOT_GROUPS,
  DEFAULT_BOOT_TABS,
  agentOpenTabState,
  applyHistoryTrailJumpState,
  applyBang,
  cleanTabUrl,
  closeOtherTabsState,
  closeAllTabsState,
  closeTabState,
  buildTabSearchView,
  buildTaskManagerView,
  computeVisibleTabs,
  createGroupForTabState,
  createBootTabSnapshot,
  createOpenedTab,
  createRuntimeTabs,
  duplicateTabState,
  recordTabHistory,
  reopenTabState,
  requestedTabCountFromLocation,
  resolveHistoryStep,
  resolveNavigationTarget,
  setTabGroupState,
  tabHistoriesFor,
  tidyTabsState,
  toggleTabAudioState,
  togglePinTabState,
  organizeTabsState,
  mergeDuplicateTabsState,
  toggleSleepingTabState,
  visibleTabBudgetForWidth,
} from "./src/tab-model.js";
import {
  createDefaultHistoryEntries,
  filterHistoryEntries,
  historyDayTag,
  removeHistoryEntries,
  toggleHistorySelection,
} from "./src/history-model.js";

const tests = [];

function test(name, fn) {
  tests.push({ name, fn });
}

function measure(name, fn, limitMs) {
  const started = performance.now();
  const value = fn();
  const ms = performance.now() - started;
  assert.ok(ms <= limitMs, `${name} took ${ms.toFixed(3)}ms, expected <= ${limitMs}ms`);
  return { value, ms };
}

test("tab count query parsing clamps invalid input", () => {
  assert.equal(requestedTabCountFromLocation({ href: "file:///nova.html?turing_tabs=240" }), 240);
  assert.equal(requestedTabCountFromLocation({ href: "file:///nova.html?turing_tabs=-12" }), 0);
  assert.equal(requestedTabCountFromLocation({ href: "file:///nova.html?turing_tabs=abc" }), 0);
});

test("navigation target resolves URLs, search terms, and bangs", () => {
  assert.equal(cleanTabUrl("https://example.com/docs"), "example.com/docs");
  assert.deepEqual(applyBang("!mdn content visibility"), {
    url: "developer.mozilla.org/search?q=content%20visibility",
    name: "MDN",
    term: "content visibility",
  });
  assert.deepEqual(resolveNavigationTarget("https://example.com/docs"), {
    kind: "mock",
    query: "https://example.com/docs",
    url: "example.com/docs",
    title: "example.com/docs",
    bangName: null,
  });
  assert.deepEqual(resolveNavigationTarget("browser performance"), {
    kind: "mock",
    query: "browser performance",
    url: "google.com/search?q=browser%20performance",
    title: "browser performance - Search",
    bangName: null,
  });
});

test("tab history records, dedupes, moves, and truncates forward entries", () => {
  const tabs = [createOpenedTab(1, "example.com")];
  let histories = tabHistoriesFor(tabs);
  histories = recordTabHistory(histories, 1, "example.com/docs", "Docs");
  histories = recordTabHistory(histories, 1, "example.com/docs", "Docs");
  assert.equal(histories[1].stack.length, 2);
  const back = resolveHistoryStep(histories, 1, -1);
  assert.equal(back.entry.url, "example.com");
  histories = back.histories;
  histories = recordTabHistory(histories, 1, "example.com/new", "New");
  assert.deepEqual(histories[1].stack.map((entry) => entry.url), ["example.com", "example.com/new"]);
});

test("tab lifecycle state preserves active selection and restore state", () => {
  const tabs = [
    createOpenedTab(1, "a.example"),
    createOpenedTab(2, "b.example"),
    createOpenedTab(3, "c.example"),
  ];
  const closedActive = closeTabState(tabs, 2, 2, 99);
  assert.equal(closedActive.activeTabId, 3);
  assert.deepEqual(closedActive.tabs.map((tab) => tab.id), [1, 3]);
  const duplicate = duplicateTabState(tabs, 1, 4);
  assert.deepEqual(duplicate.tabs.map((tab) => tab.id), [1, 4, 2, 3]);
  const loadPatch = buildNavigationLoadPatch({ kind: "duplicate", url: "https://a.example" });
  const loadingDuplicate = duplicateTabState(tabs, 1, 40, loadPatch);
  assert.equal(loadingDuplicate.tab.browserHref, "https://a.example/");
  assert.equal(loadingDuplicate.tab.actualNetwork, true);
  assert.equal(loadingDuplicate.tab.status, "loading");
  const reopened = reopenTabState([closedActive.closedTab], 0, 5);
  assert.equal(reopened.tab.id, 5);
  assert.equal(reopened.closedTabs.length, 0);
  const loadingReopened = reopenTabState([closedActive.closedTab], 0, 50, buildNavigationLoadPatch({ kind: "reopen", url: closedActive.closedTab.url }));
  assert.equal(loadingReopened.tab.browserHref, "https://b.example/");
  assert.equal(loadingReopened.tab.actualNetwork, true);
  assert.equal(loadingReopened.tab.status, "loading");
  const allClosed = closeAllTabsState(tabs, 6);
  assert.equal(allClosed.tabs.length, 1);
  assert.equal(allClosed.lastSession.length, 3);
});

test("tab management actions preserve pin order, groups, and close targets", () => {
  const tabs = [
    createOpenedTab(1, "linear.app/a", { heat: 0 }),
    createOpenedTab(2, "github.com/b", { heat: 2 }),
    createOpenedTab(3, "mercury.com/c", { heat: 2, pin: true }),
    createOpenedTab(4, "youtube.com/d", { heat: 2 }),
    createOpenedTab(5, "example.com/e", { heat: 1 }),
  ];
  const pinned = togglePinTabState(tabs, 4);
  assert.deepEqual(pinned.map((tab) => tab.id), [3, 4, 1, 2, 5]);
  assert.equal(pinned.find((tab) => tab.id === 4).pin, true);
  const unpinned = togglePinTabState(pinned, 3);
  assert.deepEqual(unpinned.map((tab) => tab.id), [4, 3, 1, 2, 5]);
  assert.equal(unpinned.find((tab) => tab.id === 3).pin, false);

  const grouped = createGroupForTabState(tabs, DEFAULT_BOOT_GROUPS, 5, "g-test");
  assert.equal(grouped.groups["g-test"].name, "Example");
  assert.equal(grouped.tabs.find((tab) => tab.id === 5).group, "g-test");

  const tidy = tidyTabsState(tabs, 2);
  assert.deepEqual(tidy.tabs.map((tab) => tab.id), [1, 2, 3, 5]);
  assert.deepEqual(tidy.removedTabs.map((tab) => tab.id), [4]);

  const closed = closeOtherTabsState(tabs, 1);
  assert.deepEqual(closed.tabs.map((tab) => tab.id), [1, 3]);
  assert.deepEqual(closed.victims.map((tab) => tab.id), [2, 4, 5]);
});

test("tab context state helpers update audio, groups, and trail jumps", () => {
  const tabs = [
    createOpenedTab(1, "linear.app/a", { audio: "muted", group: "g1" }),
    createOpenedTab(2, "github.com/b"),
  ];
  const unmuted = toggleTabAudioState(tabs, 1);
  assert.equal(unmuted.audio, "on");
  assert.equal(unmuted.tabs.find((tab) => tab.id === 1).audio, "on");
  assert.equal(toggleTabAudioState(tabs, 404).changed, false);

  const removed = setTabGroupState(tabs, 1, null);
  assert.equal(removed.tabs.find((tab) => tab.id === 1).group, undefined);
  const assigned = setTabGroupState(removed.tabs, 2, "g2");
  assert.equal(assigned.tabs.find((tab) => tab.id === 2).group, "g2");
  assert.equal(setTabGroupState(assigned.tabs, 2, "g2").changed, false);

  const histories = tabHistoriesFor(tabs);
  const trailStack = [
    { url: "linear.app/a", title: "Linear A", t: 1 },
    { url: "linear.app/b", title: "Linear B", t: 1 },
    { url: "linear.app/c", title: "Linear C", t: 1 },
  ];
  const jumped = applyHistoryTrailJumpState({ tabs, histories, activeTabId: 1, trailStack, index: 2 });
  assert.equal(jumped.entry.url, "linear.app/c");
  assert.equal(jumped.tabs.find((tab) => tab.id === 1).url, "linear.app/c");
  assert.deepEqual(jumped.histories[1].stack.map((entry) => entry.url), ["linear.app/a", "linear.app/b", "linear.app/c"]);
  assert.equal(jumped.histories[1].i, 2);
  assert.equal(applyHistoryTrailJumpState({ tabs, histories, activeTabId: 1, trailStack, index: 99 }), null);
});

test("agent tabs avoid duplicate domains", () => {
  const tabs = [createOpenedTab(1, "example.com/a")];
  assert.equal(agentOpenTabState(tabs, "https://example.com/b", 2), null);
  assert.equal(agentOpenTabState(tabs, "https://servo.org/", 3).domain, "servo.org");
});

test("visible tab budgeting keeps active tabs reachable with collapsed groups", () => {
  const tabs = createRuntimeTabs(DEFAULT_BOOT_TABS, 240);
  const budget = visibleTabBudgetForWidth(1200, 20);
  assert.equal(budget, 19);
  const active = tabs[tabs.length - 1].id;
  const visible = computeVisibleTabs(tabs, DEFAULT_BOOT_GROUPS, active, budget);
  assert.ok(visible.visTabs.some((tab) => tab.id === active));
  assert.ok(visible.hidTabs.length > 0);
  assert.ok(visible.visTabs.length <= budget + 2);
});

test("boot tab snapshot stays bounded for hundreds of tabs", () => {
  const { value: snapshot, ms } = measure("createBootTabSnapshot(240)", () => createBootTabSnapshot(DEFAULT_BOOT_TABS, 240, 24), 2);
  assert.equal(snapshot.totalTabs, 240);
  assert.equal(snapshot.visibleTabs.length, 24);
  assert.equal(snapshot.hiddenTabs, 216);
  return { ms };
});

test("history filtering and bulk removal remain stable on large lists", () => {
  const { value: entries, ms } = measure("createDefaultHistoryEntries(2000)", () => createDefaultHistoryEntries(2000), 12);
  assert.equal(entries.length, 2000);
  assert.ok(filterHistoryEntries(entries, { range: "today" }).every((entry) => entry.day === "Today"));
  assert.ok(filterHistoryEntries(entries, { query: "github" }).every((entry) => /github/i.test(`${entry.t} ${entry.u}`)));
  assert.equal(historyDayTag(entries, 0), "Today");
  const selected = toggleHistorySelection(toggleHistorySelection(new Set(), entries[0].id), entries[1].id);
  const removed = removeHistoryEntries(entries, selected);
  assert.equal(removed.length, 1998);
  return { ms };
});

test("tab search across spaces stays bounded for hundreds of tabs", () => {
  const tabs = createRuntimeTabs(DEFAULT_BOOT_TABS, 1000);
  const spaceStore = {
    personal: {
      tabs: Array.from({ length: 300 }, (_, index) => createOpenedTab(20000 + index, `personal.example/path/${index}`)),
    },
    research: {
      tabs: Array.from({ length: 300 }, (_, index) => createOpenedTab(30000 + index, `research-only.example/archive/${index}`)),
    },
  };
  const { value: view, ms } = measure("buildTabSearchView(1600 tabs)", () => buildTabSearchView({
    tabs,
    spaceId: "work",
    spaceStore,
    query: "research-only",
    limit: 60,
  }), 8);
  assert.equal(view.resultCount, 60);
  assert.equal(view.scannedCount, 1600);
  assert.ok(view.rows.every((row) => row.t.url.includes("research-only.example")));
  assert.ok(view.rows.some((row) => row.space === "research" && row.here === false));
  assert.equal(view.noResults, false);
  assert.equal(buildTabSearchView({ tabs, query: "no matching domain" }).noResults, true);
  return { ms };
});

test("organize and tidy stay bounded across a thousand tabs", () => {
  const tabs = createRuntimeTabs(DEFAULT_BOOT_TABS, 1000).map((tab, index) => ({
    ...tab,
    url: index % 53 === 0 ? `youtube.com/watch/${index}` : tab.url,
    pin: index % 97 === 0,
    heat: index % 4,
  }));
  const { value: organized, ms: organizeMs } = measure("organizeTabsState(1000 tabs)", () => organizeTabsState(tabs), 8);
  assert.ok(organized.made >= 3);
  assert.ok(organized.tabs.slice(0, organized.tabs.filter((tab) => tab.pin).length).every((tab) => tab.pin));
  assert.ok(Object.keys(organized.groups).length >= 3);
  const { value: tidied, ms: tidyMs } = measure("tidyTabsState(1000 tabs)", () => tidyTabsState(organized.tabs, organized.tabs[0].id), 4);
  assert.ok(tidied.removed > 100);
  assert.ok(tidied.tabs.every((tab) => tab.pin || tab.heat < 2 || tab.id === organized.tabs[0].id));
  return { organize_ms: Number(organizeMs.toFixed(3)), tidy_ms: Number(tidyMs.toFixed(3)) };
});

test("task manager resources, sleeping tabs, and duplicate merge stay bounded", () => {
  const tabs = [
    createOpenedTab(1, "linear.app/a"),
    createOpenedTab(2, "linear.app/a"),
    createOpenedTab(3, "github.com/b"),
    createOpenedTab(4, "github.com/b"),
    createOpenedTab(5, "servo.org/c"),
  ];
  const slept = toggleSleepingTabState(tabs, 5);
  assert.equal(slept.changed, true);
  assert.equal(slept.asleep, true);
  const awakeView = buildTaskManagerView(tabs, { rowLimit: 10 });
  const sleepView = buildTaskManagerView(slept.tabs, { rowLimit: 10 });
  assert.equal(sleepView.sleepingTabs, 1);
  assert.ok(sleepView.savedMemory > 0);
  assert.ok(sleepView.totalMemory < awakeView.totalMemory);
  assert.equal(sleepView.duplicateExtra, 2);
  assert.equal(sleepView.duplicateAddressCount, 2);

  const merged = mergeDuplicateTabsState(slept.tabs, sleepView.duplicateUrls, 4);
  assert.equal(merged.removed, 2);
  assert.equal(merged.activeTabId, 3);
  assert.deepEqual(merged.tabs.map((tab) => tab.id), [1, 3, 5]);

  const bigTabs = createRuntimeTabs(DEFAULT_BOOT_TABS, 1000).map((tab, index) => ({
    ...tab,
    asleep: index % 17 === 0,
    url: tab.url !== "nova://newtab" && index % 41 === 0 ? "duplicate.example/shared" : tab.url,
  }));
  const { value: view, ms } = measure("buildTaskManagerView(1000 tabs)", () => buildTaskManagerView(bigTabs, { rowLimit: 120 }), 8);
  assert.equal(view.totalTabs, 999);
  assert.equal(view.renderedRows, 120);
  assert.equal(view.rows.length, 120);
  assert.equal(view.truncated, true);
  assert.ok(view.sleepingTabs > 40);
  assert.ok(view.duplicateExtra > 10);
  return { ms: Number(ms.toFixed(3)) };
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
const report = {
  total: results.length,
  passed: results.length - failed.length,
  failed: failed.length,
  duration_ms: Number((performance.now() - started).toFixed(3)),
  results,
};

console.log(JSON.stringify(report, null, 2));
if (failed.length > 0) process.exit(1);
