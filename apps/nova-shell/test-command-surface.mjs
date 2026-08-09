import assert from "node:assert/strict";
import { performance } from "node:perf_hooks";
import {
  buildCommandActionPanelView,
  buildCommandDetailView,
  buildCommandItemActions,
  buildCommandPaletteFooterView,
  buildCommandPaletteList,
  buildCommandRenderRows,
  clampCommandSelection,
  commandPaletteKeyAction,
  countCommandsByGroup,
  dispatchCommandAction,
  dispatchCommandItemAction,
  dispatchQuickCommandAction,
  instantAnswer,
  parseCommandDestination,
} from "./src/command-palette-model.js";
import {
  activeSiteForTab,
  buildCurlCommand,
  clearCurrentSiteData,
  createPrivateTab,
  normalizeBrowserUrl,
} from "./src/browser-actions-model.js";
import {
  DEFAULT_BOOT_GROUPS,
  DEFAULT_BOOT_TABS,
  createRuntimeTabs,
} from "./src/tab-model.js";
import {
  applySidebarGroupMove,
  applySidebarRowDrop,
  buildSidebarSections,
} from "./src/sidebar-model.js";
import {
  applySavedLayoutState,
  assignPaneState,
  clampSplitRatio,
  closeSplitState,
  createSavedLayoutEntry,
  forgetSavedLayoutState,
  nudgeSplitRatio,
  sanitizeSplitId,
  saveLayoutState,
  selectSplitTarget,
  swapPanesState,
  toggleSplitState,
} from "./src/panes-model.js";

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

test("instant answers handle calculator, focus timer, compatible units, and invalid pairs", () => {
  assert.deepEqual(instantAnswer("zen 25"), { type: "zentimer", n: 25 });
  assert.deepEqual(instantAnswer("2 + 2 * 3"), { type: "answer", text: "8", sub: "2 + 2 * 3" });
  assert.deepEqual(instantAnswer("10 mi to km"), { type: "answer", text: "16.09 km", sub: "10 mi to km" });
  assert.deepEqual(instantAnswer("5 kg to lbs"), { type: "answer", text: "11.02 lb", sub: "5 kg to lbs" });
  assert.deepEqual(instantAnswer("32 f to c"), { type: "answer", text: "0.0 C", sub: "32 f to c" });
  assert.deepEqual(instantAnswer("10 kg to mi"), null);
});

test("command palette filters developer commands until developer mode is enabled", () => {
  const normal = buildCommandPaletteList({ query: "devtools", dev: false });
  assert.equal(normal.some((item) => item[1] === "DevTools"), false);
  const developer = buildCommandPaletteList({ query: "devtools", dev: true });
  assert.equal(developer.some((item) => item[1] === "DevTools" && item[4] === "dock:elements"), true);
});

test("command palette ranks answers, go targets, tabs, closed tabs, and layouts", () => {
  const tabs = [
    { id: 1, title: "Active", url: "active.example" },
    { id: 2, title: "Docs Tab", url: "developer.mozilla.org/docs" },
  ];
  const closed = [{ id: 3, title: "Closed Docs", url: "docs.example" }];
  const layouts = [{ name: "Docs Pair", ld: "left.example", rd: "right.example", ratio: 0.62 }];
  const list = buildCommandPaletteList({
    query: "docs",
    dev: false,
    tabs,
    activeId: 1,
    closed,
    layouts,
    splitOpen: true,
  });
  assert.deepEqual(list[0], ["nav", "Go to \"docs\"", "Open address or search the web", "Globe", "go:docs"]);
  assert.equal(list.some((item) => item[0] === "tab" && item[4] === "tab:2"), true);
  assert.equal(list.some((item) => item[0] === "closed" && item[4] === "reopenat:0"), true);
  assert.equal(list.some((item) => item[0] === "layout" && item[4] === "layout:0"), true);
});

test("command palette generation stays bounded with hundreds of tabs", () => {
  const tabs = createRuntimeTabs(DEFAULT_BOOT_TABS, 240);
  const { value: list, ms } = measure("buildCommandPaletteList(240 tabs)", () => buildCommandPaletteList({
    query: "github",
    dev: true,
    tabs,
    activeId: tabs[0].id,
    closed: tabs.slice(1, 12),
    layouts: Array.from({ length: 20 }, (_, index) => ({
      name: `Layout ${index}`,
      ld: "left.example",
      rd: "right.example",
      ratio: 0.5,
    })),
    history: [],
    quicks: [],
  }), 6);
  assert.ok(list.length < 80);
  assert.ok(list.some((item) => item[0] === "nav" && item[4] === "go:github"));
  return { ms };
});

test("command groups keep core shell categories populated", () => {
  const counts = countCommandsByGroup(buildCommandPaletteList({ dev: true }));
  assert.ok(counts.nav >= 8);
  assert.ok(counts.view >= 20);
  assert.ok(counts.set >= 8);
  assert.ok(counts.dev >= 6);
  assert.ok(counts.sec >= 3);
});

test("command render rows precompute group headers, shortcuts, and tags", () => {
  const commands = [
    ["nav", "New Tab", "Open", "Plus", "newtab"],
    ["nav", "History", "Browse", "HistoryIcon", "history"],
    ["view", "Reader", "Read", "BookOpen", "reader"],
    ["answer", "= 4", "2+2", "Sparkles", "noop"],
  ];
  const rows = buildCommandRenderRows(commands);
  assert.deepEqual(rows.map((row) => ({
    index: row.index,
    groupLabel: row.groupLabel,
    groupCount: row.groupCount,
    tag: row.tag,
    tagIsShortcut: row.tagIsShortcut,
    isAnswer: row.isAnswer,
  })), [
    { index: 0, groupLabel: "Navigate", groupCount: 2, tag: "Cmd+T", tagIsShortcut: true, isAnswer: false },
    { index: 1, groupLabel: null, groupCount: 2, tag: "Command", tagIsShortcut: false, isAnswer: false },
    { index: 2, groupLabel: "View", groupCount: 1, tag: "Cmd+Shift+R", tagIsShortcut: true, isAnswer: false },
    { index: 3, groupLabel: "Answer", groupCount: 1, tag: "Answer", tagIsShortcut: false, isAnswer: true },
  ]);
  assert.equal(rows[0].command, commands[0]);
  assert.equal(rows[2].destination, "reader");
});

test("command render rows stay bounded for large command lists", () => {
  const commands = Array.from({ length: 10000 }, (_, index) => {
    const group = index % 5 === 0 ? "nav" : index % 5 === 1 ? "view" : index % 5 === 2 ? "set" : index % 5 === 3 ? "tab" : "closed";
    return [group, `Command ${index}`, `Subtitle ${index}`, "Globe", index % 7 === 0 ? "reader" : "go:example.com/" + index];
  });
  const { value: rows, ms } = measure("buildCommandRenderRows(10000)", () => buildCommandRenderRows(commands), 35);
  assert.equal(rows.length, 10000);
  assert.equal(rows[0].groupLabel, "Navigate");
  assert.equal(rows[0].groupCount, 2000);
  assert.equal(rows.filter((row) => row.groupLabel).length, 10000);
  return { ms };
});

test("command detail view precomputes preview eligibility and metadata rows", () => {
  const nav = buildCommandDetailView(["nav", "Open Example", "Open address", "Globe", "go:example.com/some/long/path/here"]);
  assert.equal(nav.empty, false);
  assert.equal(nav.preview, true);
  assert.deepEqual(nav.metaRows, [
    { label: "Type", value: "Command", mono: false },
    { label: "Opens", value: "example.com/some/long/pa", mono: true },
    { label: "Press", value: "↵", mono: true },
  ]);

  const tab = buildCommandDetailView(["tab", "Docs", "developer.mozilla.org", "LayoutGrid", "tab:12"]);
  assert.equal(tab.preview, true);
  assert.deepEqual(tab.metaRows.map((row) => [row.label, row.value]), [
    ["Type", "Open tab"],
    ["Action", "Switch instantly"],
    ["Press", "↵"],
  ]);

  const answer = buildCommandDetailView(["answer", "= 4", "2+2", "Sparkles", "noop"]);
  assert.equal(answer.preview, false);
  assert.deepEqual(answer.metaRows.map((row) => [row.label, row.value]), [
    ["Type", "Answer"],
    ["Source", "Calculated locally"],
    ["Press", "↵"],
  ]);

  const reader = buildCommandDetailView(["view", "Reader", "Read", "BookOpen", "reader"]);
  assert.equal(reader.preview, false);
  assert.deepEqual(reader.metaRows.map((row) => [row.label, row.value]), [
    ["Type", "Command"],
    ["Press", "Cmd+Shift+R"],
  ]);
  assert.deepEqual(buildCommandDetailView(null), { empty: true, metaRows: [] });
});

test("command detail view stays bounded for large command sets", () => {
  const commands = Array.from({ length: 100000 }, (_, index) => {
    const group = index % 6 === 0 ? "nav" : index % 6 === 1 ? "recent" : index % 6 === 2 ? "top" : index % 6 === 3 ? "tab" : index % 6 === 4 ? "closed" : "answer";
    const dest = group === "nav" || group === "recent" || group === "top"
      ? "go:example.com/" + index
      : group === "tab"
      ? "tab:" + index
      : group === "closed"
      ? "reopenat:" + index
      : "noop";
    return [group, `Command ${index}`, `Subtitle ${index}`, "Globe", dest];
  });
  const { value, ms } = measure("buildCommandDetailView(100000)", () => {
    let previews = 0;
    let metaRows = 0;
    for (const command of commands) {
      const view = buildCommandDetailView(command);
      if (view.preview) previews += 1;
      metaRows += view.metaRows.length;
    }
    return { previews, metaRows };
  }, 90);
  assert.ok(value.previews > 60000);
  assert.ok(value.metaRows >= 300000);
  return { ms };
});

test("command action panel view exposes actions only for an open selected command", () => {
  const command = ["tab", "Docs", "docs.example", "LayoutGrid", "tab:12"];
  const actions = buildCommandItemActions(command);
  assert.deepEqual(buildCommandActionPanelView({ actionsOpen: false, selectedCommand: command, actions }), {
    visible: false,
    title: "Actions",
    actions,
    actionCount: 3,
  });
  assert.deepEqual(buildCommandActionPanelView({ actionsOpen: true, selectedCommand: null, actions }), {
    visible: false,
    title: "Actions",
    actions,
    actionCount: 3,
  });
  assert.deepEqual(buildCommandActionPanelView({ actionsOpen: true, selectedCommand: command, actions }), {
    visible: true,
    title: "Actions",
    actions,
    actionCount: 3,
  });
  assert.deepEqual(buildCommandActionPanelView({ actionsOpen: true, selectedCommand: command, actions: null }), {
    visible: true,
    title: "Actions",
    actions: [],
    actionCount: 0,
  });
});

test("command palette footer view normalizes shell status labels", () => {
  assert.deepEqual(buildCommandPaletteFooterView({ tabCount: 12.8, shieldOn: true }), {
    brand: "Nova",
    status: "12 tabs · Shield on",
    openLabel: "Open",
    openKey: "↵",
    actionsLabel: "Actions",
    actionsKey: "⌘K",
  });
  assert.equal(buildCommandPaletteFooterView({ tabCount: -4, shieldOn: false }).status, "0 tabs · Shield off");
  assert.equal(buildCommandPaletteFooterView({ tabCount: Number.NaN, shieldOn: true }).status, "0 tabs · Shield on");
});

test("command palette footer and action panel views stay bounded under shell churn", () => {
  const command = ["nav", "Go", "Open", "Globe", "go:example.com"];
  const actions = buildCommandItemActions(command);
  const { value, ms } = measure("buildCommandPaletteFooterView+ActionPanel(100000)", () => {
    let visible = 0;
    let chars = 0;
    for (let index = 0; index < 100000; index += 1) {
      const footer = buildCommandPaletteFooterView({
        tabCount: index % 241,
        shieldOn: (index & 1) === 0,
      });
      const panel = buildCommandActionPanelView({
        actionsOpen: (index & 3) !== 0,
        selectedCommand: command,
        actions,
      });
      if (panel.visible) visible += 1;
      chars += footer.status.length + panel.actionCount;
    }
    return { visible, chars };
  }, 70);
  assert.equal(value.visible, 75000);
  assert.ok(value.chars > 0);
  return { ms };
});

test("command palette keyboard selection clamps and submits through model actions", () => {
  assert.equal(clampCommandSelection(4, 3), 2);
  assert.equal(clampCommandSelection(-4, 3), 0);
  assert.equal(clampCommandSelection(2, 0), 0);
  assert.deepEqual(commandPaletteKeyAction({ key: "ArrowDown", selection: 1, listLength: 3 }), {
    preventDefault: true,
    submit: false,
    selection: 2,
  });
  assert.deepEqual(commandPaletteKeyAction({ key: "ArrowDown", selection: 2, listLength: 3 }), {
    preventDefault: true,
    submit: false,
    selection: 2,
  });
  assert.deepEqual(commandPaletteKeyAction({ key: "ArrowUp", selection: 0, listLength: 3 }), {
    preventDefault: true,
    submit: false,
    selection: 0,
  });
  assert.deepEqual(commandPaletteKeyAction({ key: "Enter", selection: 9, listLength: 3 }), {
    preventDefault: true,
    submit: true,
    selection: 2,
  });
  assert.deepEqual(commandPaletteKeyAction({ key: "Escape", selection: 1, listLength: 3 }), {
    preventDefault: false,
    submit: false,
    selection: 1,
  });
});

test("quick command dispatcher invokes only allowlisted quick actions", () => {
  const calls = [];
  const handlers = {
    newTab: () => calls.push("newTab"),
    copy: () => calls.push("copy"),
    reader: () => calls.push("reader"),
    split: () => calls.push("split"),
    zen: () => calls.push("zen"),
  };
  for (const action of ["newtab", "copy", "reader", "split", "zen"]) {
    assert.equal(dispatchQuickCommandAction(action, handlers).handled, true);
  }
  assert.deepEqual(dispatchQuickCommandAction("unknown", handlers), {
    action: "unknown",
    handled: false,
  });
  assert.deepEqual(calls, ["newTab", "copy", "reader", "split", "zen"]);
});

test("command palette keyboard and quick actions stay bounded under repeated input", () => {
  const keys = ["ArrowDown", "ArrowDown", "ArrowUp", "Enter", "Escape"];
  const quicks = ["newtab", "copy", "reader", "split", "zen", "unknown"];
  let selection = 0;
  let handled = 0;
  const handlers = {
    newTab: () => { handled += 1; },
    copy: () => { handled += 1; },
    reader: () => { handled += 1; },
    split: () => { handled += 1; },
    zen: () => { handled += 1; },
  };
  const { value, ms } = measure("commandPaletteKeyAction+quick(100000)", () => {
    let submitted = 0;
    for (let index = 0; index < 100000; index += 1) {
      const keyAction = commandPaletteKeyAction({
        key: keys[index % keys.length],
        selection,
        listLength: 64,
      });
      selection = keyAction.selection;
      if (keyAction.submit) submitted += 1;
      if (dispatchQuickCommandAction(quicks[index % quicks.length], handlers).handled) submitted += 1;
    }
    return submitted;
  }, 80);
  assert.ok(value > 0);
  assert.ok(handled > 80000);
  return { ms };
});

test("visible browser action commands route to typed destinations", () => {
  const commands = buildCommandPaletteList({ dev: true });
  const destinations = new Set(commands.map((command) => command[4]));
  assert.ok(destinations.has("hardreload"));
  assert.ok(destinations.has("copycurl"));
  assert.ok(destinations.has("clearsitedata"));
  assert.ok(destinations.has("privatetab"));
  assert.equal(commands.some((command) => command[1] === "Hard reload" && command[4] === "noop"), false);
  assert.equal(commands.some((command) => command[1] === "Copy as cURL" && command[4] === "noop"), false);
  assert.equal(commands.some((command) => command[1] === "Clear cookies & site data" && command[4] === "noop"), false);
  assert.equal(commands.some((command) => command[1] === "Open private tab" && command[4] === "noop"), false);
});

test("command destination parser classifies navigation, tabs, views, and browser actions", () => {
  assert.deepEqual(parseCommandDestination("go:github.com"), {
    kind: "navigate",
    value: "github.com",
    closePalette: true,
  });
  assert.deepEqual(parseCommandDestination("tab:42"), {
    kind: "switch-tab",
    id: 42,
    closePalette: true,
  });
  assert.deepEqual(parseCommandDestination("reopenat:3"), {
    kind: "reopen-closed",
    index: 3,
    closePalette: true,
  });
  assert.deepEqual(parseCommandDestination("settings:developer"), {
    kind: "shell-view",
    view: "settings",
    section: "developer",
    closePalette: true,
  });
  assert.deepEqual(parseCommandDestination("agents:watches"), {
    kind: "shell-view",
    view: "agents",
    section: "watches",
    closePalette: true,
  });
  assert.deepEqual(parseCommandDestination("dock:network"), {
    kind: "dock",
    tab: "network",
    closePalette: true,
  });
  assert.deepEqual(parseCommandDestination("layout:4"), {
    kind: "apply-layout",
    index: 4,
    closePalette: true,
  });
  assert.deepEqual(parseCommandDestination("hardreload"), {
    kind: "hard-reload",
    closePalette: true,
  });
});

test("command destination parsing stays bounded for command execution stress", () => {
  const destinations = [
    "go:example.com",
    "tab:4",
    "reopenat:2",
    "settings:performance",
    "agents:connections",
    "dock:security",
    "layout:1",
    "hardreload",
    "copycurl",
    "clearsitedata",
    "privatetab",
    "reader",
    "split",
    "noop",
  ];
  const { value, ms } = measure("parseCommandDestination(100000)", () => {
    let routed = 0;
    for (let index = 0; index < 100000; index += 1) {
      const parsed = parseCommandDestination(destinations[index % destinations.length]);
      if (parsed.closePalette) routed += 1;
    }
    return routed;
  }, 80);
  assert.equal(value, 100000);
  return { ms };
});

test("command action dispatcher invokes typed handlers without JSX-specific routing", () => {
  const calls = [];
  const handlers = {
    navigate: (value) => calls.push(["navigate", value]),
    switchTab: (id) => calls.push(["switchTab", id]),
    reopenClosed: (index) => calls.push(["reopenClosed", index]),
    hardReload: () => calls.push(["hardReload"]),
    side: (side) => calls.push(["side", side]),
    shellView: (view, section) => calls.push(["shellView", view, section]),
    openDock: (tab) => calls.push(["openDock", tab]),
    zenTimer: (minutes) => calls.push(["zenTimer", minutes]),
    applyLayout: (index) => calls.push(["applyLayout", index]),
  };

  assert.deepEqual(dispatchCommandAction(parseCommandDestination("go:example.com"), handlers), {
    kind: "navigate",
    handled: true,
    closePalette: true,
  });
  dispatchCommandAction(parseCommandDestination("tab:8"), handlers);
  dispatchCommandAction(parseCommandDestination("reopenat:2"), handlers);
  dispatchCommandAction(parseCommandDestination("hardreload"), handlers);
  dispatchCommandAction(parseCommandDestination("reading"), handlers);
  dispatchCommandAction(parseCommandDestination("settings:developer"), handlers);
  dispatchCommandAction(parseCommandDestination("dock:network"), handlers);
  dispatchCommandAction(parseCommandDestination("zentimer:25"), handlers);
  dispatchCommandAction(parseCommandDestination("layout:3"), handlers);
  assert.deepEqual(calls, [
    ["navigate", "example.com"],
    ["switchTab", 8],
    ["reopenClosed", 2],
    ["hardReload"],
    ["side", "reading"],
    ["shellView", "settings", "developer"],
    ["openDock", "network"],
    ["zenTimer", 25],
    ["applyLayout", 3],
  ]);
});

test("command action dispatch stays bounded for palette execution stress", () => {
  const actions = [
    parseCommandDestination("go:example.com"),
    parseCommandDestination("tab:4"),
    parseCommandDestination("reopenat:2"),
    parseCommandDestination("settings:performance"),
    parseCommandDestination("dock:security"),
    parseCommandDestination("layout:1"),
    parseCommandDestination("hardreload"),
    parseCommandDestination("copycurl"),
    parseCommandDestination("reader"),
    parseCommandDestination("split"),
    parseCommandDestination("noop"),
  ];
  let count = 0;
  const handlers = {
    navigate: () => { count += 1; },
    switchTab: () => { count += 1; },
    reopenClosed: () => { count += 1; },
    shellView: () => { count += 1; },
    openDock: () => { count += 1; },
    applyLayout: () => { count += 1; },
    hardReload: () => { count += 1; },
    copyCurl: () => { count += 1; },
    reader: () => { count += 1; },
    split: () => { count += 1; },
  };
  const { value, ms } = measure("dispatchCommandAction(100000)", () => {
    let closed = 0;
    for (let index = 0; index < 100000; index += 1) {
      const result = dispatchCommandAction(actions[index % actions.length], handlers);
      if (result.closePalette) closed += 1;
    }
    return closed;
  }, 100);
  assert.equal(value, 100000);
  assert.ok(count > 90000);
  return { ms };
});

test("command item actions expose typed secondary palette actions", () => {
  assert.deepEqual(buildCommandItemActions(["tab", "Docs", "docs.example", "LayoutGrid", "tab:12"]).map((action) => ({
    label: action.label,
    kind: action.kind,
    id: action.id,
    closeActions: action.closeActions,
  })), [
    { label: "Switch to tab", kind: "run-command", id: undefined, closeActions: undefined },
    { label: "Split with this tab", kind: "split-tab", id: 12, closeActions: undefined },
    { label: "Close tab", kind: "close-tab", id: 12, closeActions: true },
  ]);
  assert.deepEqual(buildCommandItemActions(["nav", "Go", "Open", "Globe", "go:example.com"]).map((action) => ({
    label: action.label,
    kind: action.kind,
    value: action.value,
  })), [
    { label: "Open here", kind: "run-command", value: undefined },
    { label: "Open in new tab", kind: "open-new", value: "example.com" },
  ]);
  assert.deepEqual(buildCommandItemActions(["layout", "Pair", "Left - Right", "Columns2", "layout:3"]).map((action) => ({
    label: action.label,
    kind: action.kind,
    index: action.index,
    closeActions: action.closeActions,
  })), [
    { label: "Open layout", kind: "run-command", index: undefined, closeActions: undefined },
    { label: "Forget layout", kind: "forget-layout", index: 3, closeActions: true },
  ]);
  assert.deepEqual(buildCommandItemActions(["closed", "Docs", "docs.example", "HistoryIcon", "reopenat:0"]).map((action) => action.label), ["Reopen tab"]);
  assert.deepEqual(buildCommandItemActions(["view", "Reader", "Read", "BookOpen", "reader"]).map((action) => action.label), ["Run"]);
  assert.deepEqual(buildCommandItemActions(null), []);
});

test("command item action dispatcher stays typed and bounded", () => {
  const calls = [];
  const handlers = {
    runCommand: (command) => calls.push(["runCommand", command[4]]),
    splitTab: (id) => calls.push(["splitTab", id]),
    closeTab: (id) => calls.push(["closeTab", id]),
    openNew: (value) => calls.push(["openNew", value]),
    forgetLayout: (index) => calls.push(["forgetLayout", index]),
  };
  const actions = [
    ...buildCommandItemActions(["tab", "Docs", "docs.example", "LayoutGrid", "tab:12"]),
    ...buildCommandItemActions(["nav", "Go", "Open", "Globe", "go:example.com"]),
    ...buildCommandItemActions(["layout", "Pair", "Left - Right", "Columns2", "layout:3"]),
  ];
  for (const action of actions) dispatchCommandItemAction(action, handlers);
  assert.deepEqual(calls, [
    ["runCommand", "tab:12"],
    ["splitTab", 12],
    ["closeTab", 12],
    ["runCommand", "go:example.com"],
    ["openNew", "example.com"],
    ["runCommand", "layout:3"],
    ["forgetLayout", 3],
  ]);
  assert.deepEqual(dispatchCommandItemAction(actions[2], handlers), {
    kind: "close-tab",
    handled: true,
    closeActions: true,
  });
});

test("command item action building and dispatch stay bounded for large palettes", () => {
  const commands = [
    ["tab", "Docs", "docs.example", "LayoutGrid", "tab:12"],
    ["nav", "Go", "Open", "Globe", "go:example.com"],
    ["layout", "Pair", "Left - Right", "Columns2", "layout:3"],
    ["closed", "Closed", "closed.example", "HistoryIcon", "reopenat:0"],
    ["view", "Reader", "Read", "BookOpen", "reader"],
  ];
  let handled = 0;
  const handlers = {
    runCommand: () => { handled += 1; },
    splitTab: () => { handled += 1; },
    closeTab: () => { handled += 1; },
    openNew: () => { handled += 1; },
    forgetLayout: () => { handled += 1; },
  };
  const { value, ms } = measure("build+dispatchCommandItemActions(100000)", () => {
    let actionsSeen = 0;
    for (let index = 0; index < 100000; index += 1) {
      const actions = buildCommandItemActions(commands[index % commands.length]);
      actionsSeen += actions.length;
      dispatchCommandItemAction(actions[actions.length - 1], handlers);
    }
    return actionsSeen;
  }, 120);
  assert.ok(value >= 100000);
  assert.equal(handled, 100000);
  return { ms };
});

test("browser action helpers normalize URLs, private tabs, and per-site clearing", () => {
  const tab = { id: 7, title: "Docs", url: "developer.mozilla.org/en-US/docs" };
  assert.equal(activeSiteForTab(tab), "developer.mozilla.org");
  assert.equal(normalizeBrowserUrl(tab.url), "https://developer.mozilla.org/en-US/docs");
  assert.equal(buildCurlCommand(tab), 'curl.exe -L "https://developer.mozilla.org/en-US/docs"');
  assert.equal(buildCurlCommand({ url: "nova://newtab" }), null);

  const privateTab = createPrivateTab(9);
  assert.equal(privateTab.private, true);
  assert.equal(privateTab.url, "nova://private");
  assert.equal(privateTab.title, "Private Tab");

  const cleared = clearCurrentSiteData({
    tab,
    perms: { "developer.mozilla.org": { camera: true }, "example.com": { mic: true } },
    boosts: { "developer.mozilla.org": true },
    shieldSites: { "developer.mozilla.org": "strict" },
    zoomMap: { "developer.mozilla.org": 1.2 },
  });
  assert.equal(cleared.domain, "developer.mozilla.org");
  assert.equal(cleared.changed, true);
  assert.equal(cleared.perms["developer.mozilla.org"], undefined);
  assert.equal(cleared.perms["example.com"].mic, true);
  assert.deepEqual(cleared.payload.cleared, {
    permissions: true,
    boost: true,
    shield: true,
    zoom: true,
  });
});

test("sidebar grouping and row drops preserve pinned rows and group membership", () => {
  const tabs = [
    { id: 1, title: "Pinned", url: "a", pin: true },
    { id: 2, title: "Build A", url: "b", group: "sg1" },
    { id: 3, title: "Build B", url: "c", group: "sg1" },
    { id: 4, title: "Loose", url: "d" },
  ];
  const sections = buildSidebarSections(tabs, DEFAULT_BOOT_GROUPS);
  assert.equal(sections.pinned.length, 1);
  assert.equal(sections.sections[0].members.length, 2);
  assert.equal(sections.hasLooseAfterGroups, true);
  const joined = applySidebarRowDrop(tabs, 4, { join: "sg1" });
  assert.equal(joined.find((tab) => tab.id === 4).group, "sg1");
  assert.deepEqual(joined.map((tab) => tab.id), [1, 2, 3, 4]);
  const before = applySidebarRowDrop(joined, 4, { before: 2 });
  assert.deepEqual(before.map((tab) => tab.id), [1, 4, 2, 3]);
  assert.equal(before.find((tab) => tab.id === 4).group, "sg1");
});

test("sidebar group moves never cross pinned rows", () => {
  const tabs = [
    { id: 1, title: "Pinned", url: "a", pin: true },
    { id: 2, title: "Loose", url: "b" },
    { id: 3, title: "Group A", url: "c", group: "sg1" },
    { id: 4, title: "Group B", url: "d", group: "sg1" },
  ];
  const moved = applySidebarGroupMove(tabs, "sg1", { anchorId: 1 });
  assert.deepEqual(moved.map((tab) => tab.id), [1, 3, 4, 2]);
});

test("pane split state handles selection, swapping, closing, and sanitizing", () => {
  const tabs = [
    { id: 1, title: "Active", url: "nova://newtab" },
    { id: 2, title: "Docs", url: "developer.mozilla.org" },
    { id: 3, title: "Search", url: "example.com" },
  ];
  assert.equal(clampSplitRatio(0.1), 0.22);
  assert.equal(nudgeSplitRatio(0.75, 0.1), 0.78);
  assert.equal(selectSplitTarget(tabs, 1), 2);
  assert.deepEqual(toggleSplitState(null, tabs, 1), { splitId: 2, action: "opened" });
  assert.deepEqual(toggleSplitState(2, tabs, 1), { splitId: null, action: "closed" });
  assert.deepEqual(assignPaneState(1, 2, 1, 3), { activeId: 1, splitId: 3 });
  assert.deepEqual(closeSplitState(1, 2, "right"), { activeId: 2, splitId: null });
  assert.deepEqual(swapPanesState(1, 2, 0.4), { activeId: 2, splitId: 1, ratio: 0.6 });
  assert.equal(sanitizeSplitId(9, 1, tabs), null);
});

test("saved pane layouts dedupe, cap, apply, and forget", () => {
  const tabs = [
    { id: 1, title: "Left", url: "left.example/a", group: "sg1" },
    { id: 2, title: "Right", url: "right.example/b", group: "sg1" },
  ];
  const entry = createSavedLayoutEntry(tabs, DEFAULT_BOOT_GROUPS, 1, 2, 0.55);
  assert.equal(entry.name, "Build");
  let layouts = {};
  for (let i = 0; i < 10; i += 1) {
    layouts = saveLayoutState(layouts, "work", { ...entry, name: `Layout ${i}` }, 8).layouts;
  }
  assert.equal(layouts.work.length, 8);
  const saved = saveLayoutState(layouts, "work", layouts.work[3], 8);
  assert.equal(saved.had, true);
  assert.equal(saved.layouts.work[0].name, layouts.work[3].name);
  const applied = applySavedLayoutState(saved.layouts, "work", 0, tabs);
  assert.equal(applied.activeId, 1);
  assert.equal(applySavedLayoutState(saved.layouts, "work", 0, tabs.slice(0, 1)).unavailable, true);
  assert.equal(forgetSavedLayoutState(saved.layouts, "work", 0).work.length, 7);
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
