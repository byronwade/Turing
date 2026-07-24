import { commandPaletteShellDestination } from "./shell-view-model.js";

export const COMMANDS = [
  ["nav", "New Tab", "Open a fresh tab", "Plus", "newtab"],
  ["nav", "History", "Browse everywhere you've been", "HistoryIcon", "history"],
  ["nav", "Downloads", "Your recent files", "Download", "downloads"],
  ["view", "Little Nova", "A throwaway mini window - browse without committing a tab", "Columns2", "littlewin"],
  ["view", "Agent Mode", "Typed powers, dry-run first, you confirm every consequential step", "Sparkles", "agent"],
  ["view", "Research Canvas", "2-4 linked panes with cited evidence", "Columns2", "canvas"],
  ["view", "Time Machine", "Every state of this project, versioned", "RotateCw", "timemachine"],
  ["view", "Resource Truth Center", "Every megabyte owned, every freeze explained", "Activity", "resources"],
  ["view", "Project details", "Identity, budgets, AI authority, sharing", "SlidersHorizontal", "inspector"],
  ["nav", "Import from another browser", "High-fidelity migration with a full report", "Download", "migrate"],
  ["nav", "Extensions", "Manage installed extensions", "Puzzle", "extensions"],
  ["set", "Settings", "All preferences", "Settings", "settings:general"],
  ["set", "Privacy & security", "Trackers, cookies, connection", "Shield", "settings:privacy"],
  ["set", "Ad blocker & shields", "Filter lists and blocking", "Ban", "settings:shields"],
  ["set", "Cookies & site data", "See and clear stored data", "Cookie", "settings:cookies"],
  ["set", "Passwords", "Your vault - logins, passkeys, health check", "KeyRound", "settings:passwords"],
  ["set", "Workspace & export", "Everything as plain .nova text", "FileText", "settings:workspace"],
  ["view", "Agents", "Activity, rules, schedules and connections", "Gavel", "agents:activity"],
  ["view", "Agent activity", "Every action an agent took, with receipts", "ScrollText", "agents:activity"],
  ["view", "What agents may do", "Capabilities: look, act, spend", "Gavel", "agents:rules"],
  ["view", "Agent schedules", "Recurring work the agent runs on its own", "Sparkles", "agents:schedules"],
  ["view", "Watched pages", "Pages Nova re-reads on a timer", "Radio", "agents:watches"],
  ["view", "Connections", "Tools an agent can reach", "Plug", "agents:connections"],
  ["view", "Waiting on you", "Approve or deny what agents queued", "Gavel", "approvals"],
  ["view", "Find on page", "Highlight every match - Cmd+F", "Search", "find"],
  ["view", "Link hints", "Reach any control from the keyboard - Alt+Cmd+L", "Command", "hints"],
  ["view", "Search all tabs", "Every tab in every space - Alt+Cmd+A", "Layers", "tabsearch"],
  ["view", "Reading list", "What you saved for later - Alt+Cmd+R", "BookOpen", "reading"],
  ["view", "Project notes", "A scratchpad per space - Shift+Cmd+N", "FileText", "notes"],
  ["view", "Task manager", "Memory and CPU per tab - Shift+Cmd+M", "Activity", "taskm"],
  ["view", "Capture", "Screenshot the page - Shift+Cmd+4", "Camera", "capture"],
  ["view", "Focus session", "A timer that holds back the noise - Alt+Cmd+F", "Circle", "focus"],
  ["view", "Site controls", "Permissions and zoom for this site", "SlidersHorizontal", "sitectl"],
  ["set", "Password generator", "Make a strong one and copy it", "Dices", "settings:passwords"],
  ["set", "Performance", "Memory saver, preload, GPU", "Gauge", "settings:performance"],
  ["set", "Appearance", "Theme, accent, and tab position", "Palette", "settings:appearance"],
  ["set", "Developer", "Turn developer tools on or off", "Terminal", "settings:developer"],
  ["view", "Zen mode", "Hide everything but the page", "Eye", "zen"],
  ["view", "Reader mode", "Strip the page down to just the words", "BookOpen", "reader"],
  ["view", "Split view", "See this page beside another", "Columns2", "split"],
  ["nav", "Copy current address", "Put this page's link on your clipboard", "Link", "copy"],
  ["set", "Toggle theme", "Switch between dark and light", "Palette", "theme"],
  ["nav", "Bookmark this page", "Save it to your bookmarks bar", "Bookmark", "mark"],
  ["view", "Ask Nova", "Chat with your tabs - @ to add context", "Sparkles", "ai"],
  ["nav", "Switch space", "Flip between Work and Personal", "RefreshCw", "space"],
  ["nav", "Save to reading list", "Keep this page for later - Shift+Cmd+D", "BookOpen", "later"],
  ["view", "Boost this site", "Give it your accent - Nova remembers per site", "Palette", "boost"],
  ["view", "Translate this page", "To English, with one-tap original", "Globe", "translate"],
  ["nav", "Organize tabs", "Nova groups similar tabs, names included", "LayoutGrid", "organize"],
  ["view", "Translate page", "Into English - instantly", "Globe", "translate"],
  ["view", "Tidy tabs", "Close tabs you haven't touched in a while", "Sparkles", "tidy"],
  ["dev", "DevTools", "Elements, console, network, sources & more", "Terminal", "dock:elements"],
  ["dev", "Elements", "Inspect structure & styles", "Code", "dock:elements"],
  ["dev", "Sources", "Debug with breakpoints", "FileCode", "dock:sources"],
  ["dev", "Performance", "Flame chart & web vitals", "Activity", "dock:performance"],
  ["dev", "Lighthouse", "Audit scores & opportunities", "Gauge", "dock:lighthouse"],
  ["dev", "Network", "Requests, sizes, waterfall", "Wifi", "dock:network"],
  ["dev", "Console", "Logs for this page", "Terminal", "dock:console"],
  ["dev", "Hard reload", "Bypass the cache", "RotateCw", "hardreload"],
  ["dev", "Copy as cURL", "Reproduce the request", "CornerDownLeft", "copycurl"],
  ["sec", "Security report", "Connection posture & connections", "ShieldCheck", "dock:security"],
  ["sec", "Clear cookies & site data", "For the current site", "Trash2", "clearsitedata"],
  ["sec", "Open private tab", "Ephemeral - no history", "Eye", "privatetab"],
  ["view", "Keyboard shortcuts", "Every binding", "Command", "shortcuts"],
];

export const COMMAND_SHORTCUTS = {
  ai: "Cmd+E",
  zen: "Cmd+Enter",
  reader: "Cmd+Shift+R",
  find: "Cmd+F",
  split: "Cmd+\\",
  copy: "Cmd+Shift+C",
  newtab: "Cmd+T",
  shortcuts: "Cmd+/",
};

export const COMMAND_GROUP_NAMES = {
  nav: "Navigate",
  set: "Settings",
  dev: "Developer",
  sec: "Security",
  view: "View",
  recent: "Recents",
  top: "Top sites",
  session: "Sessions",
  answer: "Answer",
  tab: "Switch to",
  closed: "Recently closed",
  layout: "Layouts",
};

export const COMMAND_TAGS = {
  nav: "Command",
  set: "Setting",
  dev: "Developer",
  sec: "Security",
  view: "Command",
  recent: "History",
  top: "Site",
  session: "Session",
  answer: "Answer",
  tab: "Open tab",
  closed: "Closed tab",
  layout: "Layout",
};

export const QUICK_COMMAND_ACTIONS = [
  ["New tab", "Plus", "newtab"],
  ["Copy link", "Link", "copy"],
  ["Reader", "BookOpen", "reader"],
  ["Split", "Columns2", "split"],
  ["Zen", "Eye", "zen"],
];

export function clampCommandSelection(selection = 0, listLength = 0) {
  const length = Number.isFinite(listLength) ? Math.max(0, Math.floor(listLength)) : 0;
  const selected = Number.isFinite(selection) ? Math.floor(selection) : 0;
  if (length === 0) return 0;
  return Math.min(length - 1, Math.max(0, selected));
}

export function commandPaletteKeyAction({ key = "", selection = 0, listLength = 0 } = {}) {
  const current = clampCommandSelection(selection, listLength);
  if (key === "ArrowDown") {
    return {
      preventDefault: true,
      submit: false,
      selection: clampCommandSelection(current + 1, listLength),
    };
  }
  if (key === "ArrowUp") {
    return {
      preventDefault: true,
      submit: false,
      selection: clampCommandSelection(current - 1, listLength),
    };
  }
  if (key === "Enter") {
    return {
      preventDefault: true,
      submit: true,
      selection: current,
    };
  }
  return {
    preventDefault: false,
    submit: false,
    selection: current,
  };
}

export function dispatchQuickCommandAction(action = "", handlers = {}) {
  const id = String(action || "");
  let handled = false;
  const run = (handler) => {
    if (typeof handler !== "function") return;
    handler();
    handled = true;
  };

  if (id === "newtab") run(handlers.newTab);
  else if (id === "copy") run(handlers.copy);
  else if (id === "reader") run(handlers.reader);
  else if (id === "split") run(handlers.split);
  else if (id === "zen") run(handlers.zen);

  return { action: id, handled };
}

const UNIT_CONVERSIONS = {
  mi: ["km", 1.60934],
  km: ["mi", 0.621371],
  kg: ["lb", 2.20462],
  lb: ["kg", 0.453592],
  lbs: ["kg", 0.453592],
  ft: ["m", 0.3048],
  m: ["ft", 3.28084],
};

export function instantAnswer(query) {
  const q = query.trim();
  const zen = q.match(/^zen\s+(\d{1,3})$/i);
  if (zen) return { type: "zentimer", n: +zen[1] };

  const unit = q.match(/^([\d.]+)\s*(mi|km|kg|lbs?|ft|m)\s+to\s+(mi|km|kg|lbs?|ft|m)$/i);
  if (unit) {
    const [, amount, from, to] = unit;
    const target = to.toLowerCase() === "lbs" ? "lb" : to.toLowerCase();
    const source = from.toLowerCase() === "lbs" ? "lb" : from.toLowerCase();
    if (source === target) return { type: "answer", text: `${+amount} ${target}`, sub: q };
    const conversion = UNIT_CONVERSIONS[source];
    if (conversion?.[0] === target) return { type: "answer", text: `${(+amount * conversion[1]).toFixed(2)} ${conversion[0]}`, sub: q };
  }

  const temp = q.match(/^([\d.]+)\s*(c|f)\s+to\s+(c|f)$/i);
  if (temp) {
    const amount = +temp[1];
    const from = temp[2].toLowerCase();
    const to = temp[3].toLowerCase();
    const result = from === to
      ? `${amount} ${to.toUpperCase()}`
      : from === "c"
      ? amount * 9 / 5 + 32 + " F"
      : ((amount - 32) * 5 / 9).toFixed(1) + " C";
    return { type: "answer", text: String(result), sub: q };
  }

  if (/^[\d\s+\-*/().%]+$/.test(q) && /\d/.test(q) && /[+\-*/]/.test(q)) {
    try {
      const value = Function('"use strict";return (' + q + ")")();
      if (Number.isFinite(value)) return { type: "answer", text: String(Math.round(value * 1e6) / 1e6), sub: q };
    } catch {
      // Invalid calculator expressions just fall through to normal search.
    }
  }
  return null;
}

export function countCommandsByGroup(commands) {
  const counts = {};
  for (const [group] of commands) counts[group] = (counts[group] || 0) + 1;
  return counts;
}

export function buildCommandRenderRows(commands = [], {
  groupNames = COMMAND_GROUP_NAMES,
  shortcuts = COMMAND_SHORTCUTS,
  tags = COMMAND_TAGS,
} = {}) {
  const counts = countCommandsByGroup(commands);
  let lastGroup = null;
  return commands.map((command, index) => {
    const [group, title, subtitle, iconName, destination] = command;
    const showGroup = group !== lastGroup;
    if (showGroup) lastGroup = group;
    const shortcut = shortcuts[destination] || null;
    return {
      index,
      key: group + title + index,
      command,
      group,
      title,
      subtitle,
      iconName,
      destination,
      groupLabel: showGroup ? groupNames[group] || group : null,
      groupCount: counts[group] || 0,
      tag: shortcut || tags[group] || "",
      tagIsShortcut: Boolean(shortcut),
      isAnswer: group === "answer",
    };
  });
}

function commandTagForGroup(group) {
  switch (group) {
    case "nav": return "Command";
    case "set": return "Setting";
    case "dev": return "Developer";
    case "sec": return "Security";
    case "view": return "Command";
    case "recent": return "History";
    case "top": return "Site";
    case "session": return "Session";
    case "answer": return "Answer";
    case "tab": return "Open tab";
    case "closed": return "Closed tab";
    case "layout": return "Layout";
    default: return "Command";
  }
}

function commandShortcutForDestination(destination) {
  switch (destination) {
    case "ai": return "Cmd+E";
    case "zen": return "Cmd+Enter";
    case "reader": return "Cmd+Shift+R";
    case "find": return "Cmd+F";
    case "split": return "Cmd+\\";
    case "copy": return "Cmd+Shift+C";
    case "newtab": return "Cmd+T";
    case "shortcuts": return "Cmd+/";
    default: return "↵";
  }
}

export function buildCommandDetailView(command = [], {
  shortcuts = COMMAND_SHORTCUTS,
  tags = COMMAND_TAGS,
} = {}) {
  if (!Array.isArray(command) || command.length < 5) {
    return { empty: true, metaRows: [] };
  }
  const [group, title, subtitle, iconName, destinationValue] = command;
  const destination = destinationValue == null ? "" : String(destinationValue);
  const isNavigation = destination[0] === "g" && destination[1] === "o" && destination[2] === ":";
  const type = tags === COMMAND_TAGS ? commandTagForGroup(group) : tags[group] || "Command";
  const press = shortcuts === COMMAND_SHORTCUTS ? commandShortcutForDestination(destination) : shortcuts[destination] || "↵";
  const metaRows = [
    { label: "Type", value: type, mono: false },
  ];
  if (isNavigation) {
    metaRows.push({
      label: "Opens",
      value: destination.slice(3).slice(0, 24),
      mono: true,
    });
  }
  switch (group) {
    case "recent":
      metaRows.push({ label: "Visited", value: "Today", mono: false });
      break;
    case "top":
      metaRows.push({ label: "Why", value: "You go here often", mono: false });
      break;
    case "tab":
      metaRows.push({ label: "Action", value: "Switch instantly", mono: false });
      break;
    case "closed":
      metaRows.push({ label: "Closed", value: "This session", mono: false });
      break;
    case "answer":
      metaRows.push({ label: "Source", value: "Calculated locally", mono: false });
      break;
  }
  metaRows.push({ label: "Press", value: press, mono: true });

  return {
    empty: false,
    command,
    group,
    title,
    subtitle,
    iconName,
    destination,
    preview: isNavigation || group === "tab" || group === "top" || group === "recent" || group === "closed",
    metaRows,
  };
}

export function buildCommandActionPanelView({
  actionsOpen = false,
  selectedCommand = null,
  actions = [],
} = {}) {
  const hasSelection = Array.isArray(selectedCommand) && selectedCommand.length >= 5;
  const items = Array.isArray(actions) ? actions : [];
  return {
    visible: Boolean(actionsOpen && hasSelection),
    title: "Actions",
    actions: items,
    actionCount: items.length,
  };
}

export function buildCommandPaletteFooterView({
  tabCount = 0,
  shieldOn = false,
} = {}) {
  const count = Number.isFinite(tabCount) ? Math.max(0, Math.floor(tabCount)) : 0;
  return {
    brand: "Nova",
    status: `${count} tabs · Shield ${shieldOn ? "on" : "off"}`,
    openLabel: "Open",
    openKey: "↵",
    actionsLabel: "Actions",
    actionsKey: "⌘K",
  };
}

const SIMPLE_COMMAND_DESTINATIONS = Object.freeze({
  copy: "copy",
  hardreload: "hard-reload",
  copycurl: "copy-curl",
  clearsitedata: "clear-site-data",
  privatetab: "private-tab",
  reader: "reader",
  find: "find",
  hints: "hints",
  tabsearch: "tab-search",
  reading: "side-reading",
  notes: "side-notes",
  taskm: "task-manager",
  capture: "capture",
  focus: "focus",
  sitectl: "site-controls",
  approvals: "approvals",
  split: "split",
  theme: "theme",
  mark: "bookmark",
  ai: "ai",
  organize: "organize",
  translate: "translate",
  space: "space",
  later: "later",
  littlewin: "little-window",
  inspector: "inspector",
  session: "session",
  shortcuts: "shortcuts",
  zen: "zen",
  tidy: "tidy",
  boost: "boost",
  savelayout: "save-layout",
  noop: "noop",
});

function positiveIndex(value) {
  const index = Number(value);
  return Number.isInteger(index) && index >= 0 ? index : null;
}

export function parseCommandDestination(destination = "") {
  const dest = String(destination || "").trim();
  if (!dest) return { kind: "noop", closePalette: true };
  if (dest.startsWith("go:")) return { kind: "navigate", value: dest.slice(3), closePalette: true };
  if (dest.startsWith("tab:")) return { kind: "switch-tab", id: positiveIndex(dest.slice(4)), closePalette: true };
  if (dest.startsWith("reopenat:")) return { kind: "reopen-closed", index: positiveIndex(dest.slice("reopenat:".length)), closePalette: true };
  if (dest.startsWith("zentimer:")) return { kind: "zen-timer", minutes: positiveIndex(dest.slice("zentimer:".length)), closePalette: true };
  if (dest.startsWith("dock:")) return { kind: "dock", tab: dest.slice(5) || "elements", closePalette: true };
  if (dest.startsWith("layout:")) return { kind: "apply-layout", index: positiveIndex(dest.slice(7)), closePalette: true };
  const shellRoute = commandPaletteShellDestination(dest);
  if (shellRoute.kind === "shell-view") {
    return {
      kind: "shell-view",
      view: shellRoute.view,
      section: shellRoute.section,
      closePalette: true,
    };
  }
  const simple = SIMPLE_COMMAND_DESTINATIONS[dest];
  if (simple) return { kind: simple, closePalette: true };
  return { kind: "shell-view", view: dest, section: null, closePalette: true, fallback: true };
}

export function dispatchCommandAction(action = {}, handlers = {}) {
  const kind = action?.kind || "noop";
  let handled = false;
  const run = (handler, ...args) => {
    if (typeof handler !== "function") return;
    handler(...args);
    handled = true;
  };

  if (kind === "navigate") run(handlers.navigate, action.value);
  else if (kind === "switch-tab" && action.id != null) run(handlers.switchTab, action.id);
  else if (kind === "reopen-closed" && action.index != null) run(handlers.reopenClosed, action.index);
  else if (kind === "copy") run(handlers.copy);
  else if (kind === "hard-reload") run(handlers.hardReload);
  else if (kind === "copy-curl") run(handlers.copyCurl);
  else if (kind === "clear-site-data") run(handlers.clearSiteData);
  else if (kind === "private-tab") run(handlers.privateTab);
  else if (kind === "reader") run(handlers.reader);
  else if (kind === "find") run(handlers.find);
  else if (kind === "hints") run(handlers.hints);
  else if (kind === "tab-search") run(handlers.tabSearch);
  else if (kind === "side-reading") run(handlers.side, "reading");
  else if (kind === "side-notes") run(handlers.side, "notes");
  else if (kind === "task-manager") run(handlers.taskManager);
  else if (kind === "capture") run(handlers.capture);
  else if (kind === "focus") run(handlers.focus);
  else if (kind === "site-controls") run(handlers.siteControls);
  else if (kind === "approvals") run(handlers.approvals);
  else if (kind === "split") run(handlers.split);
  else if (kind === "theme") run(handlers.theme);
  else if (kind === "bookmark") run(handlers.bookmark);
  else if (kind === "ai") run(handlers.ai);
  else if (kind === "organize") run(handlers.organize);
  else if (kind === "translate") run(handlers.translate);
  else if (kind === "space") run(handlers.space);
  else if (kind === "later") run(handlers.later);
  else if (kind === "little-window") run(handlers.littleWindow);
  else if (kind === "inspector") run(handlers.inspector);
  else if (kind === "boost") run(handlers.boost);
  else if (kind === "zen-timer" && action.minutes != null) run(handlers.zenTimer, action.minutes);
  else if (kind === "session") run(handlers.session);
  else if (kind === "shell-view") run(handlers.shellView, action.view, action.section);
  else if (kind === "dock") run(handlers.openDock, action.tab);
  else if (kind === "shortcuts") run(handlers.shortcuts);
  else if (kind === "zen") run(handlers.zen);
  else if (kind === "tidy") run(handlers.tidy);
  else if (kind === "apply-layout" && action.index != null) run(handlers.applyLayout, action.index);
  else if (kind === "save-layout") run(handlers.saveLayout);
  else if (kind === "noop") handled = true;

  return {
    kind,
    handled,
    closePalette: action?.closePalette !== false,
  };
}

export function buildCommandItemActions(command = []) {
  if (!Array.isArray(command) || command.length < 5) return [];
  const [group, , , , destValue] = command;
  const dest = String(destValue || "");
  if (group === "tab") {
    const id = positiveIndex(dest.slice(4));
    return [
      { label: "Switch to tab", kind: "run-command", command },
      { label: "Split with this tab", kind: "split-tab", id },
      { label: "Close tab", kind: "close-tab", id, closeActions: true },
    ];
  }
  if (dest.startsWith("go:")) {
    return [
      { label: "Open here", kind: "run-command", command },
      { label: "Open in new tab", kind: "open-new", value: dest.slice(3) },
    ];
  }
  if (group === "layout" && dest.startsWith("layout:")) {
    return [
      { label: "Open layout", kind: "run-command", command },
      { label: "Forget layout", kind: "forget-layout", index: positiveIndex(dest.slice(7)), closeActions: true },
    ];
  }
  if (group === "closed") return [{ label: "Reopen tab", kind: "run-command", command }];
  return [{ label: "Run", kind: "run-command", command }];
}

export function dispatchCommandItemAction(action = {}, handlers = {}) {
  const kind = action?.kind || "noop";
  let handled = false;
  const run = (handler, ...args) => {
    if (typeof handler !== "function") return;
    handler(...args);
    handled = true;
  };

  if (kind === "run-command") run(handlers.runCommand, action.command);
  else if (kind === "split-tab" && action.id != null) run(handlers.splitTab, action.id);
  else if (kind === "close-tab" && action.id != null) run(handlers.closeTab, action.id);
  else if (kind === "open-new") run(handlers.openNew, action.value);
  else if (kind === "forget-layout" && action.index != null) run(handlers.forgetLayout, action.index);
  else if (kind === "noop") handled = true;

  return {
    kind,
    handled,
    closeActions: Boolean(action?.closeActions),
  };
}

export function buildCommandPaletteList({
  query = "",
  dev = false,
  tabs = [],
  activeId = null,
  closed = [],
  layouts = [],
  splitOpen = false,
  history = [],
  quicks = [],
} = {}) {
  const trimmed = query.trim();
  const ql = trimmed.toLowerCase();
  // Private tabs stay out of the palette: their URLs would otherwise be
  // browsable from the switcher and, once closed, from "Recently closed".
  const others = tabs.filter((tab) => tab.id !== activeId && !tab.private && !tab.incognito);

  const tabItems = others
    .filter((tab) => !ql || (tab.label || tab.title).toLowerCase().includes(ql) || tab.url.toLowerCase().includes(ql))
    .slice(0, ql ? 4 : 3)
    .map((tab) => ["tab", tab.label || tab.title, tab.url, "LayoutGrid", "tab:" + tab.id]);

  // Filter before slicing, like tabItems above: slicing first meant a search
  // could only ever find the 3 most recently closed tabs.
  const closedItems = closed
    .map((tab, index) => [tab, index])
    .reverse()
    .filter(([tab]) => !ql || (tab.label || tab.title || "").toLowerCase().includes(ql))
    .slice(0, 3)
    .map(([tab, index]) => ["closed", tab.label || tab.title, tab.url, "HistoryIcon", "reopenat:" + index]);

  const layoutItems = layouts
    .map((layout, index) => [layout, index])
    .filter(([layout]) => !ql || layout.name.toLowerCase().includes(ql) || "layout".includes(ql))
    .slice(0, 4)
    .map(([layout, index]) => [
      "layout",
      layout.name,
      layout.ld + " - " + layout.rd + " - " + Math.round(layout.ratio * 100) + "/" + Math.round((1 - layout.ratio) * 100),
      "Columns2",
      "layout:" + index,
    ]);

  const saveItem = splitOpen && (!ql || "save this layout".includes(ql))
    ? [["layout", "Save this layout", "Remember both panes and their size for this space", "Columns2", "savelayout"]]
    : [];

  const base = COMMANDS.filter(([group, title, subtitle, , dest]) => {
    if (!dev && (group === "dev" || String(dest).startsWith("dock:"))) return false;
    return !ql || title.toLowerCase().includes(ql) || subtitle.toLowerCase().includes(ql);
  });

  if (ql) {
    const answer = instantAnswer(trimmed);
    const head = [];
    if (answer?.type === "answer") head.push(["answer", "= " + answer.text, answer.sub, "Sparkles", "noop"]);
    if (answer?.type === "zentimer") {
      head.push([
        "answer",
        `Focus for ${answer.n} minute${answer.n === 1 ? "" : "s"}`,
        "Zen until the timer ends - Esc to leave early",
        "Eye",
        "zentimer:" + answer.n,
      ]);
    }
    const navItem = ["nav", `Go to "${trimmed}"`, "Open address or search the web", "Globe", "go:" + trimmed];
    // "Go to …" used to be unconditionally first, so typing a feature name and
    // pressing Enter searched the web instead of running the command the user
    // was clearly naming. Anything that looks like an address still navigates
    // first; otherwise a command whose title starts with the query wins.
    const looksLikeAddress = /[./:]/.test(trimmed);
    const titleMatches = base.filter(([, title]) => String(title).toLowerCase().startsWith(ql));
    if (!looksLikeAddress && titleMatches.length) {
      const rest = base.filter((row) => !titleMatches.includes(row));
      return [...head, ...titleMatches, navItem, ...layoutItems, ...saveItem, ...tabItems, ...closedItems, ...rest];
    }
    head.push(navItem);
    return [...head, ...layoutItems, ...saveItem, ...tabItems, ...closedItems, ...base];
  }

  const recents = history.slice(0, 3).map((entry) => ["recent", entry.t, entry.u, "HistoryIcon", "go:" + entry.u]);
  const tops = quicks.slice(0, 4).map((site) => [
    "top",
    site.name,
    "Open",
    "Globe",
    "go:" + site.name.toLowerCase().replace(/\s/g, "") + ".com",
  ]);
  const session = [["session", "Resume yesterday", "Reopen your last session - 4 tabs", "RefreshCw", "session"]];
  return [...layoutItems, ...saveItem, ...tabItems, ...recents, ...tops, ...closedItems, ...session, ...base];
}
