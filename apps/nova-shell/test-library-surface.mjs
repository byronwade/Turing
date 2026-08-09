import assert from "node:assert/strict";
import { performance } from "node:perf_hooks";
import {
  DEFAULT_DOWNLOAD_ITEMS,
  buildBookmarksView,
  buildDownloadsView,
  buildReadingView,
  buildWorkspaceExport,
  clearDownloadItems,
  filterBookmarks,
  filterDownloads,
  filterReadingItems,
  removeDownloadItem,
  saveReadingItem,
  summarizeDownloads,
  toggleBookmarkState,
  toggleReadingReadState,
} from "./src/library-model.js";
import { calculateVirtualWindow, renderedWindowBudget } from "./src/virtual-list-model.js";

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

test("reading list saves real tabs, skips new tabs, dedupes, and estimates minutes deterministically", () => {
  const empty = saveReadingItem([], { id: 1, title: "New", url: "nova://newtab" }, 100);
  assert.equal(empty.saved, false);
  assert.equal(empty.reason, "empty");
  assert.equal(empty.reading.length, 0);

  const tab = { id: 2, label: "Servo docs", title: "Fallback", url: "servo.org/docs" };
  const saved = saveReadingItem([], tab, 101);
  assert.equal(saved.saved, true);
  assert.equal(saved.item.id, 101);
  assert.equal(saved.item.title, "Servo docs");
  assert.equal(saved.item.url, "servo.org/docs");
  assert.ok(saved.item.mins >= 3 && saved.item.mins <= 14);

  const duped = saveReadingItem(saved.reading, tab, 102);
  assert.equal(duped.saved, false);
  assert.equal(duped.reason, "duplicate");
  assert.equal(duped.reading.length, 1);
  assert.equal(duped.reading[0].mins, saved.item.mins);
});

test("reading list filters unread and toggles read state by id or url", () => {
  let reading = [
    { id: 1, title: "Servo docs", url: "servo.org/docs", mins: 4, read: false },
    { id: 2, title: "Rust release notes", url: "blog.rust-lang.org", mins: 6, read: true },
  ];
  assert.deepEqual(filterReadingItems(reading, "rust").map((item) => item.id), [2]);
  assert.deepEqual(filterReadingItems(reading, "", { unreadOnly: true }).map((item) => item.id), [1]);
  reading = toggleReadingReadState(reading, 1);
  assert.equal(reading[0].read, true);
  reading = toggleReadingReadState(reading, "blog.rust-lang.org");
  assert.equal(reading[1].read, false);
});

test("reading view composes unread counts, filters, and virtual rows", () => {
  const reading = [
    { id: 1, title: "Servo docs", url: "servo.org/docs", mins: 4, read: false },
    { id: 2, title: "Rust release notes", url: "blog.rust-lang.org", mins: 6, read: true },
    { id: 3, title: "Servo layout", url: "servo.org/layout", mins: 7, read: false },
  ];
  const windowState = calculateVirtualWindow({
    scrollTop: 0,
    viewportHeight: 116,
    rowHeight: 58,
    count: 2,
    overscan: 1,
  });
  const view = buildReadingView(reading, { query: "servo", unreadOnly: true, rowHeight: 58, windowState });
  assert.equal(view.totalCount, 3);
  assert.equal(view.filteredCount, 2);
  assert.equal(view.unreadCount, 2);
  assert.equal(view.empty, false);
  assert.equal(view.noResults, false);
  assert.deepEqual(view.visible.map((item) => item.id), [1, 3]);

  const none = buildReadingView(reading, { query: "missing" });
  assert.equal(none.noResults, true);
});

test("bookmarks add, remove, skip new tabs, split display names, and search", () => {
  const siteFactory = (letter) => ({ letter, style: { color: "currentColor" } });
  const unavailable = toggleBookmarkState([], { title: "New", url: "nova://newtab" }, siteFactory);
  assert.equal(unavailable.action, "unavailable");
  assert.equal(unavailable.bookmarks.length, 0);

  const added = toggleBookmarkState([], {
    title: "Example Product \u2014 Launch Notes With Extra Words",
    url: "example.com/launch",
  }, siteFactory);
  assert.equal(added.action, "added");
  assert.equal(added.bookmarks[0].name, "Example Product");
  assert.equal(added.bookmarks[0].letter, "E");
  assert.equal(filterBookmarks(added.bookmarks, "launch").length, 1);

  const removed = toggleBookmarkState(added.bookmarks, { title: "Example", url: "example.com/launch" }, siteFactory);
  assert.equal(removed.action, "removed");
  assert.equal(removed.bookmarks.length, 0);
  assert.equal(filterBookmarks([{ name: "Cafe Notes", u: "example.com/cafe" }], "CAFE").length, 1);
  assert.equal(filterBookmarks([{ name: "Caf\u00e9 Notes", u: "example.com/cafe" }], "caf\u00e9").length, 1);
  assert.equal(filterBookmarks([{ name: "C++ Reference", u: "example.com/cpp" }], "c++").length, 1);
});

test("bookmark view composes search and virtual rows", () => {
  const bookmarks = [
    { name: "GitHub Project", u: "github.com/nova" },
    { name: "Servo Docs", u: "servo.org/docs" },
    { name: "GitHub Issues", u: "github.com/nova/issues" },
  ];
  const windowState = calculateVirtualWindow({
    scrollTop: 0,
    viewportHeight: 80,
    rowHeight: 40,
    count: 2,
    overscan: 1,
  });
  const view = buildBookmarksView(bookmarks, { query: "github", rowHeight: 40, windowState });
  assert.equal(view.totalCount, 3);
  assert.equal(view.filteredCount, 2);
  assert.deepEqual(view.visible.map((item) => item.name), ["GitHub Project", "GitHub Issues"]);
  assert.equal(buildBookmarksView(bookmarks, { query: "missing" }).noResults, true);
});

test("downloads summarize, filter, remove, and clear without mutating the source list", () => {
  const summary = summarizeDownloads(DEFAULT_DOWNLOAD_ITEMS);
  assert.equal(summary.count, 7);
  assert.equal(summary.active, 2);
  assert.equal(summary.done, 4);
  assert.equal(summary.blocked, 1);
  assert.equal(summary.totalMbLabel, "4981.7");
  assert.deepEqual(filterDownloads(DEFAULT_DOWNLOAD_ITEMS, { status: "blocked" }).map((item) => item.n), ["tracker-bundle.exe"]);
  assert.equal(filterDownloads(DEFAULT_DOWNLOAD_ITEMS, { query: "ubuntu" })[0].n.includes("impossibly-long-filename"), true);
  const removed = removeDownloadItem(DEFAULT_DOWNLOAD_ITEMS, "empty-report.pdf");
  assert.equal(removed.length, 6);
  assert.equal(DEFAULT_DOWNLOAD_ITEMS.length, 7);
  assert.deepEqual(clearDownloadItems(), []);
});

test("downloads view composes filters, summaries, and virtual rows", () => {
  const windowState = calculateVirtualWindow({
    scrollTop: 0,
    viewportHeight: 216,
    rowHeight: 72,
    count: DEFAULT_DOWNLOAD_ITEMS.length,
    overscan: 2,
  });
  const view = buildDownloadsView(DEFAULT_DOWNLOAD_ITEMS, {
    query: "zip",
    status: "active",
    rowHeight: 72,
    windowState,
  });
  assert.equal(view.totalCount, 7);
  assert.equal(view.filteredCount, 2);
  assert.equal(view.empty, false);
  assert.equal(view.noResults, false);
  assert.equal(view.summary.totalMbLabel, "4981.7");
  assert.equal(view.filteredSummary.active, 2);
  assert.deepEqual(view.visible.map((item) => item.n), ["site-photos-jul.zip", "design-tokens.zip"]);

  const none = buildDownloadsView(DEFAULT_DOWNLOAD_ITEMS, { query: "missing" });
  assert.equal(none.noResults, true);
  assert.equal(none.visible.length, 0);
});

test("workspace export obeys include toggles, excludes new tabs, caps logs, and omits vault contents", () => {
  const doc = buildWorkspaceExport({
    tabs: [
      { url: "nova://newtab", title: "New" },
      { url: "servo.org", title: "Servo", group: "build" },
      { url: "thorbis.com", label: "Thorbis", group: null },
    ],
    spaces: [{ id: "work", name: "Work", tint: "#2e8dff" }],
    spaceId: "work",
    reading: [{ url: "servo.org/docs", title: "Servo docs", read: false }],
    notesBySpace: { work: "ship it" },
    layouts: { work: [{ name: "Docs", ld: "servo.org", rd: "github.com", ratio: 0.5 }] },
    agentCaps: { nav: "allow" },
    watches: [{ url: "example.com", every: "daily", extra: "ignored" }],
    agentLog: Array.from({ length: 25 }, (_, index) => ({
      t: `t${index}`,
      agent: "watcher",
      verb: "checked",
      target: `site-${index}`,
      status: "ok",
    })),
    include: { tabs: true, spaces: true, reading: true, notes: true, layouts: true, agents: true, vault: true },
    agentCapabilityDefaults: [
      ["read", "Read", "", "allow"],
      ["nav", "Navigate", "", "ask"],
    ],
    exported: "2026-07-22T12:00:00Z",
  });
  assert.equal(doc.format, "turing/1.0");
  assert.equal(doc.exported, "2026-07-22T12:00:00Z");
  assert.deepEqual(doc.tabs.map((tab) => tab.url), ["servo.org", "thorbis.com"]);
  assert.deepEqual(doc.spaces, [{ id: "work", name: "Work" }]);
  assert.deepEqual(doc.reading, [{ url: "servo.org/docs", title: "Servo docs", read: false }]);
  assert.equal(doc.agents.capabilities.read, "allow");
  assert.equal(doc.agents.capabilities.nav, "allow");
  assert.equal(doc.agents.watching[0].extra, undefined);
  assert.equal(doc.agents.log.length, 20);
  assert.equal(doc.vault, "<encrypted blob omitted>");

  const minimal = buildWorkspaceExport({ include: { tabs: true }, exported: "2026-07-22T12:00:00Z" });
  assert.deepEqual(Object.keys(minimal), ["format", "exported", "space", "tabs"]);
});

test("large library lists stay cheap enough for shell-side filtering", () => {
  const reading = Array.from({ length: 2000 }, (_, index) => ({
    id: index,
    title: index % 5 === 0 ? `Servo research ${index}` : `Article ${index}`,
    url: `example.com/article-${index}`,
    mins: 3 + (index % 12),
    read: index % 3 === 0,
  }));
  const bookmarks = Array.from({ length: 2000 }, (_, index) => ({
    name: index % 7 === 0 ? `GitHub Project ${index}` : `Bookmark ${index}`,
    u: `example.com/bookmark-${index}`,
  }));
  const downloads = Array.from({ length: 2000 }, (_, index) => ({
    n: index % 11 === 0 ? `ubuntu-${index}.iso` : `file-${index}.zip`,
    z: `${index % 100}.0 MB`,
    d: "downloads.example",
    st: index % 13 === 0 ? "blocked" : index % 2 === 0 ? "active" : "done",
    pct: index % 100,
  }));

  const { value: unread, ms: readingMs } = measure("filterReadingItems(2000)", () => filterReadingItems(reading, "servo", { unreadOnly: true }), 8);
  const { value: matchedBookmarks, ms: bookmarksMs } = measure("filterBookmarks(2000)", () => filterBookmarks(bookmarks, "github"), 8);
  const { value: activeDownloads, ms: downloadsMs } = measure("filterDownloads(2000)", () => filterDownloads(downloads, { query: "ubuntu", status: "active" }), 8);
  const { value: downloadSummary, ms: summaryMs } = measure("summarizeDownloads(2000)", () => summarizeDownloads(downloads), 8);

  assert.ok(unread.length > 0);
  assert.ok(matchedBookmarks.length > 0);
  assert.ok(activeDownloads.length > 0);
  assert.equal(downloadSummary.count, 2000);
  return { reading_ms: readingMs, bookmarks_ms: bookmarksMs, downloads_ms: downloadsMs, summary_ms: summaryMs };
});

test("large download views stay bounded for future download history growth", () => {
  const downloads = Array.from({ length: 50000 }, (_, index) => ({
    n: index % 29 === 0 ? `linux-${index}.iso` : `asset-${index}.zip`,
    z: `${index % 400}.0 MB`,
    d: index % 3 === 0 ? "releases.example" : "cdn.example",
    st: index % 17 === 0 ? "blocked" : index % 2 === 0 ? "active" : "done",
    pct: index % 100,
  }));
  const filteredCount = downloads.filter((item) => item.st === "active" && item.n.includes("linux")).length;
  const windowState = calculateVirtualWindow({
    scrollTop: 25_000,
    viewportHeight: 720,
    rowHeight: 72,
    count: filteredCount,
    overscan: 4,
  });
  const { value: view, ms } = measure("buildDownloadsView(50000)", () => buildDownloadsView(downloads, {
    query: "linux",
    status: "active",
    rowHeight: 72,
    windowState,
  }), 18);
  assert.equal(view.filteredCount, filteredCount);
  assert.ok(view.visible.length <= renderedWindowBudget({ viewportHeight: 720, rowHeight: 72, overscan: 4 }));
  assert.equal(view.empty, false);
  return { downloads_view_ms: ms, visible_rows: view.visible.length, filtered_count: view.filteredCount };
});

test("large reading and bookmark views stay bounded for side panels", () => {
  const reading = Array.from({ length: 50000 }, (_, index) => ({
    id: index,
    title: index % 31 === 0 ? `Servo deep dive ${index}` : `Article ${index}`,
    url: `example.com/read-${index}`,
    mins: 3 + (index % 12),
    read: index % 4 === 0,
  }));
  const bookmarks = Array.from({ length: 50000 }, (_, index) => ({
    name: index % 37 === 0 ? `GitHub tool ${index}` : `Bookmark ${index}`,
    u: `example.com/bookmark-${index}`,
  }));
  const readingMatches = reading.filter((item) => !item.read && item.title.toLowerCase().includes("servo")).length;
  const bookmarkMatches = bookmarks.filter((item) => item.name.toLowerCase().includes("github")).length;
  const readingWindow = calculateVirtualWindow({
    scrollTop: 12_000,
    viewportHeight: 580,
    rowHeight: 58,
    count: readingMatches,
    overscan: 4,
  });
  const bookmarkWindow = calculateVirtualWindow({
    scrollTop: 8_000,
    viewportHeight: 520,
    rowHeight: 40,
    count: bookmarkMatches,
    overscan: 4,
  });
  const { value: readingView, ms: readingMs } = measure("buildReadingView(50000)", () => buildReadingView(reading, {
    query: "servo",
    unreadOnly: true,
    rowHeight: 58,
    windowState: readingWindow,
  }), 18);
  const { value: bookmarkView, ms: bookmarkMs } = measure("buildBookmarksView(50000)", () => buildBookmarksView(bookmarks, {
    query: "github",
    rowHeight: 40,
    windowState: bookmarkWindow,
  }), 18);
  assert.equal(readingView.filteredCount, readingMatches);
  assert.equal(bookmarkView.filteredCount, bookmarkMatches);
  assert.ok(readingView.visible.length <= renderedWindowBudget({ viewportHeight: 580, rowHeight: 58, overscan: 4 }));
  assert.ok(bookmarkView.visible.length <= renderedWindowBudget({ viewportHeight: 520, rowHeight: 40, overscan: 4 }));
  return {
    reading_view_ms: readingMs,
    bookmark_view_ms: bookmarkMs,
    reading_visible_rows: readingView.visible.length,
    bookmark_visible_rows: bookmarkView.visible.length,
  };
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
