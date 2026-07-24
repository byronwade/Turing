export const DEFAULT_DOWNLOAD_ITEMS = [
  { n: "thorbis-quote-1042.pdf", z: "1.2 MB", d: "mercury.com", t: "2 min ago", st: "done" },
  { n: "site-photos-jul.zip", z: "48.1 MB of 112 MB", d: "linear.app", t: "now", st: "active", pct: 43 },
  { n: "tracker-bundle.exe", z: "\u2014", d: "freebies.example", t: "1 hr ago", st: "blocked" },
  { n: "ubuntu-24.04-desktop-amd64-with-an-impossibly-long-filename-that-must-ellipsize-cleanly-or-the-design-fails.iso", z: "4700.0 MB", d: "releases.ubuntu.com", t: "2 hrs ago", st: "done" },
  { n: "empty-report.pdf", z: "0.0 MB", d: "mercury.com", t: "3 hrs ago", st: "done" },
  { n: "design-tokens.zip", z: "12.4 MB", d: "figma.com", t: "just now", st: "active", pct: 3 },
  { n: "permit-application.docx", z: "220 kB", d: "county.gov", t: "Yesterday", st: "done" },
];

export function hashString(value) {
  const text = String(value || "");
  let hash = 2166136261;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

export function readingMinutesForUrl(url) {
  return 3 + (hashString(url) % 12);
}

export function isSaveableBrowserTab(tab) {
  return Boolean(tab && tab.url && tab.url !== "nova://newtab");
}

function tabTitle(tab) {
  return tab?.label || tab?.title || tab?.url || "";
}

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function needleMatcherFor(query = "") {
  const needle = query.trim();
  if (!needle) return { needle, test: () => true };
  const pattern = new RegExp(escapeRegExp(needle), "i");
  return {
    needle,
    test(value) {
      return pattern.test(String(value || ""));
    },
  };
}

export function createReadingItem(tab, id = Date.now()) {
  return {
    id,
    title: tabTitle(tab),
    url: tab.url,
    mins: readingMinutesForUrl(tab.url),
    read: false,
  };
}

export function saveReadingItem(reading, tab, id = Date.now()) {
  if (!isSaveableBrowserTab(tab)) return { reading, saved: false, reason: "empty" };
  if (reading.some((item) => item.url === tab.url)) return { reading, saved: false, reason: "duplicate" };
  const item = createReadingItem(tab, id);
  return { reading: [item, ...reading], saved: true, item };
}

export function toggleReadingReadState(reading, idOrUrl) {
  return reading.map((item) => (
    item.id === idOrUrl || item.url === idOrUrl ? { ...item, read: !item.read } : item
  ));
}

export function filterReadingItems(reading, query = "", options = {}) {
  const matcher = needleMatcherFor(query);
  return reading.filter((item) => {
    if (options.unreadOnly && item.read) return false;
    if (!matcher.needle) return true;
    return matcher.test(item.title) || matcher.test(item.url);
  });
}

export function buildReadingView(reading = [], options = {}) {
  if (options.windowState) {
    const matcher = needleMatcherFor(options.query || "");
    const unreadOnly = Boolean(options.unreadOnly);
    const start = options.windowState.start || 0;
    const end = options.windowState.end || 0;
    let filteredCount = 0;
    let unreadCount = 0;
    const visible = [];
    for (let index = 0; index < reading.length; index += 1) {
      const item = reading[index];
      if (!item.read) unreadCount += 1;
      if (unreadOnly && item.read) continue;
      if (matcher.needle && !matcher.test(item.title) && !matcher.test(item.url)) continue;
      if (filteredCount >= start && filteredCount < end) visible.push(item);
      filteredCount += 1;
    }
    return {
      totalCount: reading.length,
      filteredCount,
      unreadCount,
      empty: reading.length === 0,
      noResults: reading.length > 0 && filteredCount === 0,
      filtered: visible,
      visible,
      windowState: options.windowState,
    };
  }
  const filtered = filterReadingItems(reading, options.query || "", {
    unreadOnly: Boolean(options.unreadOnly),
  });
  const windowState = options.windowState || {
    start: 0,
    end: filtered.length,
    pad: filtered.length * (options.rowHeight || 58),
  };
  return {
    totalCount: reading.length,
    filteredCount: filtered.length,
    unreadCount: reading.filter((item) => !item.read).length,
    empty: reading.length === 0,
    noResults: reading.length > 0 && filtered.length === 0,
    filtered,
    visible: filtered.slice(windowState.start || 0, windowState.end || filtered.length),
    windowState,
  };
}

export function bookmarkNameForTab(tab, maxLength = 18) {
  const source = tabTitle(tab);
  const name = source.split(/[\u2013\u2014\u00b7|]/u)[0].trim() || tab?.url || "Bookmark";
  return name.slice(0, maxLength);
}

export function toggleBookmarkState(bookmarks, tab, siteFactory = null) {
  if (!isSaveableBrowserTab(tab)) return { bookmarks, action: "unavailable" };
  if (bookmarks.some((item) => item.u === tab.url)) {
    return {
      bookmarks: bookmarks.filter((item) => item.u !== tab.url),
      action: "removed",
    };
  }
  const name = bookmarkNameForTab(tab);
  const icon = siteFactory ? siteFactory(name[0]?.toUpperCase() || "?") : { letter: name[0]?.toUpperCase() || "?" };
  return {
    bookmarks: [...bookmarks, { ...icon, name, u: tab.url }],
    action: "added",
  };
}

export function filterBookmarks(bookmarks, query = "") {
  const matcher = needleMatcherFor(query);
  if (!matcher.needle) return bookmarks;
  return bookmarks.filter((item) => (
    matcher.test(item.name) || matcher.test(item.u)
  ));
}

export function buildBookmarksView(bookmarks = [], options = {}) {
  if (options.windowState) {
    const matcher = needleMatcherFor(options.query || "");
    const start = options.windowState.start || 0;
    const end = options.windowState.end || 0;
    let filteredCount = 0;
    const visible = [];
    for (let index = 0; index < bookmarks.length; index += 1) {
      const item = bookmarks[index];
      if (matcher.needle && !matcher.test(item.name) && !matcher.test(item.u)) continue;
      if (filteredCount >= start && filteredCount < end) visible.push(item);
      filteredCount += 1;
    }
    return {
      totalCount: bookmarks.length,
      filteredCount,
      empty: bookmarks.length === 0,
      noResults: bookmarks.length > 0 && filteredCount === 0,
      filtered: visible,
      visible,
      windowState: options.windowState,
    };
  }
  const filtered = filterBookmarks(bookmarks, options.query || "");
  const windowState = options.windowState || {
    start: 0,
    end: filtered.length,
    pad: filtered.length * (options.rowHeight || 40),
  };
  return {
    totalCount: bookmarks.length,
    filteredCount: filtered.length,
    empty: bookmarks.length === 0,
    noResults: bookmarks.length > 0 && filtered.length === 0,
    filtered,
    visible: filtered.slice(windowState.start || 0, windowState.end || filtered.length),
    windowState,
  };
}

export function removeDownloadItem(items, name) {
  return items.filter((item) => item.n !== name);
}

export function clearDownloadItems() {
  return [];
}

export function downloadMegabytes(item) {
  const parsed = Number.parseFloat(item?.z || "");
  return Number.isFinite(parsed) ? parsed : 0;
}

export function summarizeDownloads(items) {
  let active = 0;
  let done = 0;
  let blocked = 0;
  let totalRaw = 0;
  for (const item of items) {
    totalRaw += downloadMegabytes(item);
    if (item.st === "active") active += 1;
    else if (item.st === "done") done += 1;
    else if (item.st === "blocked") blocked += 1;
  }
  const totalMb = Number(totalRaw.toFixed(1));
  return {
    count: items.length,
    active,
    done,
    blocked,
    totalMb,
    totalMbLabel: totalMb.toFixed(1),
  };
}

export function filterDownloads(items, options = {}) {
  const matcher = needleMatcherFor(options.query || "");
  return items.filter((item) => {
    if (options.status && item.st !== options.status) return false;
    if (!matcher.needle) return true;
    return matcher.test(item.n) || matcher.test(item.d) || matcher.test(item.z);
  });
}

export function buildDownloadsView(items = [], options = {}) {
  if (options.windowState) {
    const matcher = needleMatcherFor(options.query || "");
    const status = options.status || "";
    const start = options.windowState.start || 0;
    const end = options.windowState.end || 0;
    const summary = { count: items.length, active: 0, done: 0, blocked: 0, totalRaw: 0 };
    const filteredSummary = { count: 0, active: 0, done: 0, blocked: 0, totalRaw: 0 };
    let filteredCount = 0;
    const visible = [];
    for (let index = 0; index < items.length; index += 1) {
      const item = items[index];
      const mb = downloadMegabytes(item);
      summary.totalRaw += mb;
      if (item.st === "active") summary.active += 1;
      else if (item.st === "done") summary.done += 1;
      else if (item.st === "blocked") summary.blocked += 1;
      if (status && item.st !== status) continue;
      if (matcher.needle && !matcher.test(item.n) && !matcher.test(item.d) && !matcher.test(item.z)) continue;
      filteredSummary.count += 1;
      filteredSummary.totalRaw += mb;
      if (item.st === "active") filteredSummary.active += 1;
      else if (item.st === "done") filteredSummary.done += 1;
      else if (item.st === "blocked") filteredSummary.blocked += 1;
      if (filteredCount >= start && filteredCount < end) visible.push(item);
      filteredCount += 1;
    }
    const totalMb = Number(summary.totalRaw.toFixed(1));
    const filteredMb = Number(filteredSummary.totalRaw.toFixed(1));
    return {
      totalCount: items.length,
      filteredCount,
      empty: items.length === 0,
      noResults: items.length > 0 && filteredCount === 0,
      summary: { count: summary.count, active: summary.active, done: summary.done, blocked: summary.blocked, totalMb, totalMbLabel: totalMb.toFixed(1) },
      filteredSummary: { count: filteredSummary.count, active: filteredSummary.active, done: filteredSummary.done, blocked: filteredSummary.blocked, totalMb: filteredMb, totalMbLabel: filteredMb.toFixed(1) },
      filtered: visible,
      visible,
      windowState: options.windowState,
    };
  }
  const filtered = filterDownloads(items, {
    query: options.query || "",
    status: options.status || "",
  });
  const summary = summarizeDownloads(items);
  const filteredSummary = summarizeDownloads(filtered);
  const windowState = options.windowState || {
    start: 0,
    end: filtered.length,
    pad: filtered.length * (options.rowHeight || 72),
  };
  return {
    totalCount: items.length,
    filteredCount: filtered.length,
    empty: items.length === 0,
    noResults: items.length > 0 && filtered.length === 0,
    summary,
    filteredSummary,
    filtered,
    visible: filtered.slice(windowState.start || 0, windowState.end || filtered.length),
    windowState,
  };
}

export function buildWorkspaceExport({
  tabs = [],
  spaces = [],
  spaceId = "work",
  reading = [],
  notesBySpace = {},
  layouts = {},
  agentCaps = {},
  watches = [],
  agentLog = [],
  include = {},
  agentCapabilityDefaults = [],
  exported = new Date().toISOString().slice(0, 19) + "Z",
} = {}) {
  const doc = { format: "turing/1.0", exported, space: spaceId };
  if (include.tabs) {
    doc.tabs = tabs
      // Private tabs are excluded from the persisted session for the same
      // reason they must not be written into an exported, shareable file.
      .filter((tab) => tab.url !== "nova://newtab" && !tab.private && !tab.incognito)
      .map((tab) => ({ url: tab.url, title: tab.label || tab.title, group: tab.group || null }));
  }
  if (include.spaces) doc.spaces = spaces.map((space) => ({ id: space.id, name: space.name }));
  if (include.reading) doc.reading = reading.map((item) => ({ url: item.url, title: item.title, read: item.read }));
  if (include.notes) doc.notes = notesBySpace;
  if (include.layouts) doc.layouts = layouts || {};
  if (include.agents) {
    doc.agents = {
      capabilities: agentCapabilityDefaults.reduce((memo, capability) => {
        memo[capability[0]] = agentCaps[capability[0]] || capability[3];
        return memo;
      }, {}),
      watching: watches.map((watch) => ({ url: watch.url, every: watch.every })),
      log: agentLog.slice(0, 20).map((entry) => ({
        t: entry.t,
        agent: entry.agent,
        action: `${entry.verb} ${entry.target}`,
        status: entry.status,
      })),
    };
  }
  if (include.vault) doc.vault = "<encrypted blob omitted>";
  return doc;
}
