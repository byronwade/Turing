import { parseNovaUrl } from "./url-model.js";
export const DEFAULT_BOOT_TABS = [
  { id: 1, title: "Nova - New Tab", url: "nova://newtab", secure: true, heat: 1 },
  { id: 2, title: "Linear - The issue tracker built for speed", url: "linear.app/nova/team", secure: true, heat: 0, group: "sg1" },
  { id: 3, title: "Vercel - v0.app", url: "v0.app/chat", secure: true, heat: 0, group: "sg1" },
  { id: 5, title: "GitHub - nova-project", url: "github.com/nova/shell", secure: true, heat: 1, group: "sg1" },
  { id: 4, title: "Mercury - Banking for startups", url: "mercury.com/dashboard", secure: true, heat: 2, group: "sg2" },
  { id: 7, title: "Stripe - Invoices", url: "stripe.com/invoices", secure: true, heat: 0, group: "sg2" },
  { id: 6, title: "lofi beats to dispatch to - YouTube", url: "youtube.com/watch?v=jfKfPfyJRdk", secure: true, heat: 0, audio: "muted" },
  { id: 8, title: "intranet.wades.local", url: "intranet.wades.local", secure: false, heat: 0, status: "error" },
];

export const DEFAULT_BOOT_GROUPS = {
  sg1: { name: "Build", color: "#2e8dff", collapsed: false },
  sg2: { name: "Money", color: "#7ee2a8", collapsed: true },
};

export const STRESS_DOMAINS = [
  "linear.app",
  "vercel.com",
  "github.com",
  "figma.com",
  "stripe.com",
  "developer.mozilla.org",
  "supabase.com",
  "tailwindcss.com",
];

export const SEARCH_BANGS = [
  ["!gh", "github.com/search?q=", "GitHub"],
  ["!mdn", "developer.mozilla.org/search?q=", "MDN"],
  ["!yt", "youtube.com/results?search_query=", "YouTube"],
  ["!npm", "npmjs.com/search?q=", "npm"],
  ["!w", "en.wikipedia.org/w/index.php?search=", "Wikipedia"],
  ["!so", "stackoverflow.com/search?q=", "Stack Overflow"],
];

const TRACKED_URL_PATTERN = /(google\.com\/search|youtube|news\.|doubleclick)/;
export const TAB_GROUP_COLORS = ["#2e8dff", "#c792ea", "#7ee2a8", "#ffb86b", "#f472b6"];
export const TAB_ORGANIZE_RULES = [
  ["Build", "#2e8dff", /(linear|github|v0|vercel|localhost)/],
  ["Money", "#7ee2a8", /(mercury|stripe|quickbooks)/],
  ["Media", "#ffb86b", /(youtube|spotify|vimeo)/],
];
export const NEW_TAB_URL = "nova://newtab";
export const NEW_TAB_TITLE = "Nova - New Tab";

export function requestedTabCountFromLocation(locationLike = typeof window !== "undefined" ? window.location : null) {
  if (!locationLike) return 0;
  try {
    const count = Number(new URL(locationLike.href).searchParams.get("turing_tabs") || 0);
    return Number.isFinite(count) ? Math.max(0, Math.floor(count)) : 0;
  } catch {
    return 0;
  }
}

export function isTrackedUrl(url) {
  return TRACKED_URL_PATTERN.test(url || "");
}

// What a tab stores and shows. Uses the canonical display form, so the value
// can never contain userinfo — "https://apple.com@evil.example/" used to be
// stored verbatim and then rendered with "apple.com" as the emphasized domain.
export function cleanTabUrl(url) {
  const parsed = parseNovaUrl(url);
  if (parsed.internal) return parsed.display || String(url || "");
  return parsed.display || String(url || "").replace(/^https?:\/\//i, "");
}

// A destination is treated as not-secure only when it explicitly requests
// http://. Scheme-less targets are upgraded to HTTPS by Nova, and https:// and
// nova:// internal pages are secure. Derived from the raw URL before the scheme
// is stripped by cleanTabUrl.
export function deriveTabSecurity(url) {
  // Trim first: a pasted " http://evil.example" would otherwise miss the test
  // and be shown with the secure padlock.
  return !/^http:\/\//i.test(String(url || "").trim());
}

export function createNewTab(id, overrides = {}) {
  return {
    id,
    title: NEW_TAB_TITLE,
    url: NEW_TAB_URL,
    secure: true,
    heat: 0,
    ...overrides,
  };
}

export function createOpenedTab(id, url, overrides = {}) {
  const clean = cleanTabUrl(url);
  return {
    id,
    title: clean,
    url: clean,
    secure: deriveTabSecurity(url),
    heat: 0,
    ...overrides,
  };
}

export function applyBang(query) {
  const match = query.trim().match(/^(![a-z]+)\s+(.*)$/i);
  if (!match) return null;
  const bang = SEARCH_BANGS.find((entry) => entry[0] === match[1].toLowerCase());
  if (!bang) return null;
  return {
    url: bang[1] + encodeURIComponent(match[2]),
    name: bang[2],
    term: match[2],
  };
}

export function resolveNavigationTarget(query) {
  const bang = applyBang(query);
  if (bang) {
    return {
      kind: "bang",
      query,
      url: bang.url,
      title: `${bang.term} - ${bang.name}`,
      bangName: bang.name,
    };
  }
  const trimmed = query.trim();
  // Canonical form, not a hand-rolled scheme strip: the old replace was
  // case-sensitive, so "HTTP://example.com/x" kept its scheme and then broke
  // every consumer that split the string to find a domain.
  const parsed = parseNovaUrl(trimmed);
  let url = parsed.internal ? trimmed : parsed.display || trimmed.replace(/^https?:\/\//i, "");
  let title = url;
  if (!url.includes(".") || url.includes(" ")) {
    title = `${trimmed} - Search`;
    url = "google.com/search?q=" + encodeURIComponent(trimmed);
  }
  return {
    kind: "mock",
    query,
    url,
    title,
    bangName: null,
  };
}

export function createRuntimeTabs(baseTabs = DEFAULT_BOOT_TABS, count = 0) {
  if (!Number.isFinite(count) || count <= baseTabs.length) return baseTabs;
  const target = Math.min(1000, Math.floor(count));
  const tabs = baseTabs.map((tab) => ({ ...tab }));
  for (let i = tabs.length; i < target; i += 1) {
    const domain = STRESS_DOMAINS[i % STRESS_DOMAINS.length];
    tabs.push({
      id: 10000 + i,
      title: `${domain} - background tab ${i + 1}`,
      url: `${domain}/stress/${i + 1}`,
      secure: true,
      heat: i % 3,
      group: i % 11 === 0 ? "sg1" : undefined,
    });
  }
  return tabs;
}

export function createBootTabSnapshot(baseTabs = DEFAULT_BOOT_TABS, count = 0, maxVisibleTabs = 24) {
  const target = Number.isFinite(count)
    ? Math.min(1000, Math.max(baseTabs.length, Math.floor(count)))
    : baseTabs.length;
  const visibleCount = Math.min(maxVisibleTabs, target);
  const tabs = [];
  for (let i = 0; i < visibleCount; i += 1) {
    if (i < baseTabs.length) {
      tabs.push(baseTabs[i]);
      continue;
    }
    const domain = STRESS_DOMAINS[i % STRESS_DOMAINS.length];
    tabs.push({
      id: 10000 + i,
      title: `${domain} - background tab ${i + 1}`,
      url: `${domain}/stress/${i + 1}`,
      secure: true,
      heat: i % 3,
      group: i % 11 === 0 ? "sg1" : undefined,
    });
  }
  return {
    totalTabs: target,
    visibleTabs: tabs,
    hiddenTabs: target - tabs.length,
  };
}

export function tabHistoriesFor(tabs) {
  const entries = {};
  for (const tab of tabs) entries[tab.id] = { stack: [{ url: tab.url, title: tab.title }], i: 0 };
  return entries;
}

export function removeTabHistory(histories, tabId) {
  if (!histories[tabId]) return histories;
  const next = { ...histories };
  delete next[tabId];
  return next;
}

export function recordTabHistory(histories, tabId, url, title) {
  if (!url) return histories;
  const current = histories[tabId] || { stack: [], i: -1 };
  const stack = current.stack.slice(0, current.i + 1);
  const last = stack[stack.length - 1];
  if (last && last.url === url) return histories;
  return {
    ...histories,
    [tabId]: { stack: [...stack, { url, title }], i: stack.length },
  };
}

export function closeTabState(tabs, tabId, activeTabId, freshTabId, freshTabOverrides = {}) {
  const index = tabs.findIndex((tab) => tab.id === tabId);
  if (index === -1) return null;
  const closedTab = tabs[index];
  const nextTabs = tabs.filter((tab) => tab.id !== tabId);
  if (nextTabs.length === 0) {
    const freshTab = createNewTab(freshTabId, freshTabOverrides);
    return {
      tabs: [freshTab],
      activeTabId: freshTab.id,
      closedTab,
      createdFreshTab: freshTab,
    };
  }
  return {
    tabs: nextTabs,
    activeTabId: tabId === activeTabId ? nextTabs[Math.min(index, nextTabs.length - 1)].id : activeTabId,
    closedTab,
    createdFreshTab: null,
  };
}

export function duplicateTabState(tabs, tabId, newTabId, overrides = {}) {
  const index = tabs.findIndex((tab) => tab.id === tabId);
  if (index === -1) return null;
  const tab = { ...tabs[index], id: newTabId, pin: false, ...overrides };
  const nextTabs = tabs.slice();
  nextTabs.splice(index + 1, 0, tab);
  return { tabs: nextTabs, tab };
}

export function orderPinnedTabsFirst(tabs = []) {
  return [...tabs.filter((tab) => tab.pin), ...tabs.filter((tab) => !tab.pin)];
}

export function togglePinTabState(tabs = [], tabId) {
  let changed = false;
  const next = tabs.map((tab) => {
    if (tab.id !== tabId) return tab;
    changed = true;
    return { ...tab, pin: !tab.pin };
  });
  return changed ? orderPinnedTabsFirst(next) : tabs;
}

export function createGroupForTabState(tabs = [], groups = {}, tabId, groupId, colors = TAB_GROUP_COLORS) {
  const tab = tabs.find((item) => item.id === tabId);
  if (!tab) return null;
  const raw = tab.url.split(".")[0].split("/")[0].replace("www", "") || "Group";
  const name = raw[0].toUpperCase() + raw.slice(1);
  const color = colors[Object.keys(groups).length % colors.length] || colors[0] || "#2e8dff";
  return {
    groups: { ...groups, [groupId]: { name, color, collapsed: false } },
    tabs: tabs.map((item) => (item.id === tabId ? { ...item, group: groupId } : item)),
    group: { id: groupId, name, color },
  };
}

export function organizeTabsState(tabs = [], rules = TAB_ORGANIZE_RULES) {
  const groups = {};
  let made = 0;
  const groupIds = {};
  rules.forEach(([, , , id], index) => { groupIds[index] = id || "org" + index; });
  let nextTabs = tabs.map((tab) => {
    const ruleIndex = rules.findIndex(([, , pattern]) => pattern.test(tab.url || ""));
    if (ruleIndex === -1) return { ...tab, group: undefined };
    const groupId = groupIds[ruleIndex];
    if (!groups[groupId]) {
      groups[groupId] = { name: rules[ruleIndex][0], color: rules[ruleIndex][1], collapsed: false };
      made += 1;
    }
    return { ...tab, group: groupId };
  });

  for (const groupId of Object.keys(groups)) {
    if (nextTabs.filter((tab) => tab.group === groupId).length < 2) {
      delete groups[groupId];
      made -= 1;
      nextTabs = nextTabs.map((tab) => (tab.group === groupId ? { ...tab, group: undefined } : tab));
    }
  }

  const ordered = [
    ...nextTabs.filter((tab) => tab.pin),
    ...Object.keys(groups).flatMap((groupId) => nextTabs.filter((tab) => !tab.pin && tab.group === groupId)),
    ...nextTabs.filter((tab) => !tab.pin && !tab.group),
  ];
  return { tabs: ordered, groups, made };
}

export function tidyTabsState(tabs = [], activeTabId) {
  const kept = [];
  const removedTabs = [];
  for (const tab of tabs) {
    if (tab.pin || tab.heat < 2 || tab.id === activeTabId) kept.push(tab);
    else removedTabs.push(tab);
  }
  return {
    tabs: kept.length ? kept : tabs,
    removed: removedTabs.length,
    removedTabs,
  };
}

export function closeOtherTabsState(tabs = [], keepTabId) {
  const kept = [];
  const victims = [];
  for (const tab of tabs) {
    if (tab.id === keepTabId || tab.pin) kept.push(tab);
    else victims.push(tab);
  }
  return { tabs: kept, victims };
}

export function setTabGroupState(tabs = [], tabId, groupId) {
  let changed = false;
  const nextTabs = tabs.map((tab) => {
    if (tab.id !== tabId) return tab;
    const nextGroup = groupId || undefined;
    if (tab.group === nextGroup) return tab;
    changed = true;
    return { ...tab, group: nextGroup };
  });
  return {
    tabs: changed ? nextTabs : tabs,
    changed,
    groupId: groupId || undefined,
  };
}

export function toggleTabAudioState(tabs = [], tabId) {
  let changed = false;
  let audio = null;
  const nextTabs = tabs.map((tab) => {
    if (tab.id !== tabId) return tab;
    changed = true;
    audio = tab.audio === "muted" ? "on" : "muted";
    return { ...tab, audio };
  });
  return {
    tabs: changed ? nextTabs : tabs,
    changed,
    audio,
  };
}

export function applyHistoryTrailJumpState({
  tabs = [],
  histories = {},
  activeTabId,
  trailStack = [],
  index = 0,
} = {}) {
  const safeIndex = Number.isInteger(index) ? index : Number(index);
  if (!Number.isInteger(safeIndex) || safeIndex < 0 || safeIndex >= trailStack.length) return null;
  const entry = trailStack[safeIndex];
  if (!entry?.url) return null;
  let changed = false;
  const historyStack = trailStack
    .filter((item) => item?.url)
    .map(({ url, title }) => ({ url, title: title || url }));
  const nextTabs = tabs.map((tab) => {
    if (tab.id !== activeTabId) return tab;
    changed = true;
    return { ...tab, url: entry.url, title: entry.title || entry.url, heat: 0 };
  });
  if (!changed) return null;
  // safeIndex points into trailStack, but the stored stack drops url-less
  // entries — reusing it could land past the end, which made the next Back
  // step re-navigate to the page the user was already on.
  const storedIndex = trailStack.slice(0, safeIndex).filter((item) => item?.url).length;
  return {
    entry,
    tabs: nextTabs,
    histories: {
      ...histories,
      [activeTabId]: { stack: historyStack, i: storedIndex },
    },
  };
}

export function tabResourceHash(value = "") {
  let hash = 2166136261;
  const text = String(value);
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

export function resourceRowForTab(tab) {
  const hash = tabResourceHash(tab?.url || tab?.title || "");
  const awakeMemory = 40 + (hash % 380);
  const sleeping = Boolean(tab?.asleep);
  return {
    t: tab,
    mem: sleeping ? Math.max(16, Math.round(awakeMemory * 0.18)) : awakeMemory,
    savedMem: sleeping ? awakeMemory - Math.max(16, Math.round(awakeMemory * 0.18)) : 0,
    cpu: sleeping ? 0 : (hash % 47) / 10,
    sleeping,
  };
}

export function buildTaskManagerView(tabs = [], options = {}) {
  const rowLimit = Math.max(1, Math.min(500, Number(options.rowLimit || 160)));
  const rows = [];
  const byUrl = {};
  let totalMemory = 0;
  let sleepingTabs = 0;
  let savedMemory = 0;
  for (const tab of tabs) {
    if (!tab || tab.url === NEW_TAB_URL) continue;
    byUrl[tab.url] = (byUrl[tab.url] || 0) + 1;
    const row = resourceRowForTab(tab);
    totalMemory += row.mem;
    savedMemory += row.savedMem;
    if (row.sleeping) sleepingTabs += 1;
    rows.push(row);
  }
  rows.sort((a, b) => b.mem - a.mem);
  const duplicateUrls = Object.keys(byUrl).filter((url) => byUrl[url] > 1);
  const duplicateExtra = duplicateUrls.reduce((total, url) => total + byUrl[url] - 1, 0);
  return {
    rows: rows.slice(0, rowLimit),
    totalTabs: rows.length,
    renderedRows: Math.min(rows.length, rowLimit),
    totalMemory,
    sleepingTabs,
    savedMemory,
    duplicateUrls,
    duplicateExtra,
    duplicateAddressCount: duplicateUrls.length,
    truncated: rows.length > rowLimit,
  };
}

export function toggleSleepingTabState(tabs = [], tabId) {
  let changed = false;
  const nextTabs = tabs.map((tab) => {
    if (tab.id !== tabId) return tab;
    changed = true;
    return { ...tab, asleep: !tab.asleep };
  });
  return {
    tabs: changed ? nextTabs : tabs,
    changed,
    asleep: changed ? Boolean(nextTabs.find((tab) => tab.id === tabId)?.asleep) : null,
  };
}

export function mergeDuplicateTabsState(tabs = [], duplicateUrls = [], activeTabId = null) {
  const targets = new Set(duplicateUrls);
  const seen = {};
  const nextTabs = [];
  const removedTabs = [];
  for (const tab of tabs) {
    if (!targets.has(tab.url)) {
      nextTabs.push(tab);
      continue;
    }
    if (seen[tab.url]) {
      removedTabs.push(tab);
      continue;
    }
    seen[tab.url] = tab.id;
    nextTabs.push(tab);
  }
  const activeRemoved = removedTabs.find((tab) => tab.id === activeTabId);
  return {
    tabs: nextTabs,
    removed: removedTabs.length,
    removedTabs,
    activeTabId: activeRemoved ? seen[activeRemoved.url] : activeTabId,
  };
}

export function reopenTabState(closedTabs, index, newTabId, overrides = {}) {
  const tab = closedTabs[index];
  if (!tab) return null;
  const nextClosedTabs = closedTabs.slice();
  nextClosedTabs.splice(index, 1);
  const reopenedTab = { ...tab, id: newTabId, ...overrides };
  return { closedTabs: nextClosedTabs, tab: reopenedTab };
}

export function closeAllTabsState(tabs, freshTabId, freshTabOverrides = {}) {
  const freshTab = createNewTab(freshTabId, freshTabOverrides);
  return {
    lastSession: tabs,
    tabs: [freshTab],
    activeTabId: freshTab.id,
    tab: freshTab,
  };
}

export function agentOpenTabState(tabs, url, newTabId) {
  const clean = cleanTabUrl(url);
  const domain = clean.split("/")[0];
  if (tabs.some((tab) => tab.url.split("/")[0] === domain)) return null;
  return {
    // Pass the RAW url: createOpenedTab cleans it itself, and it derives the
    // security state from the scheme. Handing it the already-cleaned value
    // stripped "http://" first, so every agent-opened page — including plain
    // HTTP — claimed a secure connection.
    tab: createOpenedTab(newTabId, url),
    domain,
  };
}

export function resolveHistoryStep(tabHistories, activeTabId, direction) {
  const current = tabHistories[activeTabId] || { stack: [], i: -1 };
  const nextIndex = Math.min(Math.max(current.i + direction, 0), current.stack.length - 1);
  const entry = current.stack[nextIndex];
  if (nextIndex === current.i || !entry) return null;
  return {
    entry,
    histories: {
      ...tabHistories,
      [activeTabId]: { ...current, i: nextIndex },
    },
  };
}

export function visibleTabBudgetForWidth(width, maxVisibleTabChips, chipWidth = 56, reservedWidth = 84) {
  const computed = Math.floor((width - reservedWidth) / chipWidth);
  return Math.min(maxVisibleTabChips, Math.max(1, computed));
}

export function computeVisibleTabs(tabs, groups, active, visibleBudget) {
  let cost = 0;
  const vis = [];
  let i = 0;
  while (i < tabs.length) {
    const tab = tabs[i];
    const group = tab.group && groups[tab.group];
    if (group && group.collapsed) {
      const run = [];
      while (i < tabs.length && tabs[i].group === tab.group) {
        run.push(tabs[i]);
        i += 1;
      }
      if (cost + 1 <= visibleBudget) {
        vis.push(...run);
        cost += 1;
      }
      continue;
    }
    if (cost + 1 <= visibleBudget) {
      vis.push(tab);
      cost += 1;
    }
    i += 1;
  }
  if (vis.length === tabs.length) return { visTabs: tabs, hidTabs: [] };
  if (!vis.some((tab) => tab.id === active)) {
    const activeTab = tabs.find((tab) => tab.id === active);
    if (activeTab) {
      const drop = [...vis].reverse().find((tab) => !(tab.group && groups[tab.group]?.collapsed));
      if (drop) vis.splice(vis.indexOf(drop), 1);
      vis.push(activeTab);
    }
  }
  const visibleIds = new Set(vis.map((tab) => tab.id));
  return { visTabs: vis, hidTabs: tabs.filter((tab) => !visibleIds.has(tab.id)) };
}

export function collectTabSearchRows({
  tabs = [],
  spaceId = "default",
  spaceStore = {},
  maxRows = 2000,
} = {}) {
  const rows = [];
  const pushTab = (tab, rowSpace, here) => {
    if (!tab || rows.length >= maxRows) return;
    rows.push({ t: tab, space: rowSpace, here });
  };
  for (const tab of tabs) {
    pushTab(tab, spaceId, true);
    if (rows.length >= maxRows) return rows;
  }
  for (const rowSpace of Object.keys(spaceStore || {})) {
    if (rowSpace === spaceId) continue;
    const storedTabs = spaceStore[rowSpace]?.tabs || [];
    for (const tab of storedTabs) {
      pushTab(tab, rowSpace, false);
      if (rows.length >= maxRows) return rows;
    }
  }
  return rows;
}

export function filterTabSearchRows(rows = [], query = "", options = {}) {
  const limit = Math.max(1, Math.min(200, Number(options.limit || 60)));
  const includeNewTabs = options.includeNewTabs ?? !query.trim();
  const ql = query.trim().toLowerCase();
  const result = [];
  for (const row of rows) {
    const tab = row?.t;
    if (!tab) continue;
    if (!includeNewTabs && tab.url === NEW_TAB_URL) continue;
    if (ql) {
      const title = tab.label || tab.title || "";
      const url = tab.url || "";
      if (!title.toLowerCase().includes(ql) && !url.toLowerCase().includes(ql)) continue;
    }
    result.push(row);
    if (result.length >= limit) break;
  }
  return result;
}

export function buildTabSearchView({
  tabs = [],
  spaceId = "default",
  spaceStore = {},
  query = "",
  limit = 60,
  maxRows = 2000,
} = {}) {
  const rows = collectTabSearchRows({ tabs, spaceId, spaceStore, maxRows });
  const results = filterTabSearchRows(rows, query, { limit });
  return {
    rows: results,
    resultCount: results.length,
    scannedCount: rows.length,
    query: query.trim(),
    empty: rows.length === 0,
    noResults: rows.length > 0 && results.length === 0,
  };
}

// Scroll offsets are remembered per (tab, page) rather than per tab, so a tab
// that navigates elsewhere starts at the top instead of inheriting the previous
// page's offset. Going back to a page restores where the reader left it.
export function scrollMemoryKey(tabId, url) {
  return `${tabId}\n${String(url || "")}`;
}

export function forgetTabScrollMemory(memory, tabId) {
  if (!memory) return;
  const prefix = `${tabId}\n`;
  for (const key of Object.keys(memory)) {
    if (key.startsWith(prefix)) delete memory[key];
  }
}
