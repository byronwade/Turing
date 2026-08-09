import { useCallback, useMemo, useRef } from "react";
import {
  buildBrowserLoadCommand,
  buildBrowserSurfaceCommand,
  buildNavigationLoadPatch,
} from "./browser-session-model.js";
import {
  deriveTabSecurity,
  isTrackedUrl,
  resolveHistoryStep,
  resolveNavigationTarget,
} from "./tab-model.js";
import {
  normalizeSiteDomain,
  normalizeShieldLevel,
} from "./site-controls-model.js";
import { measureShellLoadDispatch } from "./load-performance.js";

function browserCommandTargetFromPatch(patch) {
  return {
    href: patch.browserHref,
    origin: patch.browserOrigin,
    mode: patch.loadMode,
    actualNetwork: patch.actualNetwork,
  };
}

function emitAttachedBrowserSurface(emitEngineCommand, tab, target, detail = {}) {
  const command = buildBrowserSurfaceCommand("attach", { tab, target, detail });
  if (command.payload.href && command.payload.actual_network) {
    emitEngineCommand(command.commandType, command.payload);
  }
}

function updateTabById(tabs, id, update) {
  const index = tabs.findIndex((tab) => tab.id === id);
  if (index < 0) return tabs;
  const updated = update(tabs[index]);
  if (updated === tabs[index]) return tabs;
  const next = tabs.slice();
  next[index] = updated;
  return next;
}

// Exported so every path that opens a page (including "open in new tab") runs
// the same shield decision — one of them used to skip it entirely.
export function adblockOptionsForUrl(url, adblock, shieldSites = {}) {
  const domain = normalizeSiteDomain(url);
  return {
    adblock: {
      enabled: Boolean(adblock),
      siteLevel: normalizeShieldLevel(domain ? shieldSites[domain] : "standard"),
      firstPartyOrigin: domain,
      resourceType: "document",
    },
  };
}

function emitNavigationLoad({ emitEngineCommand, action = "start", tab, loadPatch, detail = {} }) {
  const blocked = loadPatch.loadMode === "blocked";
  const target = browserCommandTargetFromPatch(loadPatch);
  const command = buildBrowserLoadCommand(blocked ? "fail" : action, {
    tab,
    target,
    detail: {
      lifecycle: blocked ? "blocked" : "attached",
      status: blocked ? "blocked" : "loading",
      ...detail,
    },
  });
  if (!blocked) {
    emitAttachedBrowserSurface(emitEngineCommand, tab, target, {
      lifecycle: "attached",
      status: "loading",
      ...detail,
    });
  }
  emitEngineCommand(command.commandType, command.payload);
}

export function useNavigationController({
  active,
  activeRef,
  adblock,
  httpsUpgrade = false,
  shieldSites = {},
  emitEngineCommand,
  note,
  record,
  setActive,
  setAutoHide,
  setCmd,
  setGlance,
  setGroups,
  setTabHistories,
  setTabs,
  setView,
  sweep,
  tabHistories,
  tabsRef,
}) {
  const loadTimers = useRef({});
  const activeHistory = tabHistories[active] || { stack: [], i: -1 };
  const canBack = activeHistory.i > 0;
  const canFwd = activeHistory.i < activeHistory.stack.length - 1;

  const activeTrail = useMemo(() => ({
    stack: activeHistory.stack.map((entry) => ({ ...entry, t: active, v: "newtab" })),
    i: activeHistory.i,
  }), [active, activeHistory]);

  const goHist = useCallback((direction) => {
    const step = resolveHistoryStep(tabHistories, active, direction);
    if (!step) return;
    const entry = step.entry;
    const loadPatch = buildNavigationLoadPatch({ kind: "history", url: entry.url }, adblockOptionsForUrl(entry.url, adblock, shieldSites));
    measureShellLoadDispatch("shell.load.dispatch.history", () => {
      emitEngineCommand("navigation.history", { direction, id: active, url: entry.url });
      emitNavigationLoad({ emitEngineCommand, tab: { id: active, url: entry.url }, loadPatch, detail: { reason: "history" } });
    }, { operation: "history", actualNetwork: loadPatch.actualNetwork });
    setTabHistories(step.histories);
    setTabs((tabs) => updateTabById(tabs, active, (tab) => ({ ...tab, url: entry.url, title: entry.title, heat: 0, ...loadPatch })));
    setView("newtab");
    sweep();
  }, [active, adblock, emitEngineCommand, setTabHistories, setTabs, setView, shieldSites, sweep, tabHistories]);

  const selectTab = useCallback((tab) => {
    emitEngineCommand("tabs.activate", { id: tab.id, url: tab.url });
    if (tab.group) {
      setGroups((groups) => (
        groups[tab.group]?.collapsed
          ? { ...groups, [tab.group]: { ...groups[tab.group], collapsed: false } }
          : groups
      ));
    }
    setActive(tab.id);
    setView("newtab");
    setAutoHide(false);
    setGlance(null);
    setTabs((tabs) => updateTabById(tabs, tab.id, (item) => (item.heat === 0 ? item : { ...item, heat: 0 })));
    record(tab.id, "newtab", tab.url, tab.title);
    sweep(adblock && isTrackedUrl(tab.url) ? "good" : "ac");
  }, [adblock, emitEngineCommand, record, setActive, setAutoHide, setGlance, setGroups, setTabs, setView, sweep]);

  const markLoading = useCallback((id) => {
    setTabs((tabs) => updateTabById(tabs, id, (tab) => (tab.status === "loading" ? tab : { ...tab, status: "loading" })));
    clearTimeout(loadTimers.current[id]);
    loadTimers.current[id] = setTimeout(() => {
      setTabs((tabs) => updateTabById(tabs, id, (tab) => (tab.status === undefined ? tab : { ...tab, status: undefined })));
    }, 750);
  }, [setTabs]);

  const reloadTab = useCallback((id = activeRef.current) => {
    const tab = tabsRef.current.find((item) => item.id === id);
    if (!tab) return;
    const loadPatch = buildNavigationLoadPatch({ kind: "reload", url: tab.url }, adblockOptionsForUrl(tab.url, adblock, shieldSites));
    measureShellLoadDispatch("shell.load.dispatch.reload", () => {
      emitEngineCommand("navigation.reload", { id, url: tab.url });
      emitNavigationLoad({ emitEngineCommand, action: "start", tab, loadPatch, detail: { reason: "reload", forceReload: true } });
    }, { operation: "reload", actualNetwork: loadPatch.actualNetwork });
    if (loadPatch.loadMode === "blocked") {
      setTabs((tabs) => updateTabById(tabs, id, (item) => ({ ...item, ...loadPatch })));
    } else {
      markLoading(id);
    }
    sweep(adblock && isTrackedUrl(tab.url) ? "good" : "ac");
  }, [activeRef, adblock, emitEngineCommand, markLoading, setTabs, shieldSites, sweep, tabsRef]);

  const navigate = useCallback((query) => {
    const target = resolveNavigationTarget(query);
    // "Always use secure connections" (flags.https) upgrades http:// requests to
    // HTTPS, so the tab reads as secure; with it off, http:// stays not-secure.
    const requestedHttp = !deriveTabSecurity(query);
    const secure = httpsUpgrade || !requestedHttp;
    const loadPatch = buildNavigationLoadPatch(target, adblockOptionsForUrl(target.url, adblock, shieldSites));
    measureShellLoadDispatch("shell.load.dispatch.navigate", () => {
      emitEngineCommand("navigation.navigate", { query: target.query, url: target.url, kind: target.kind });
      emitNavigationLoad({ emitEngineCommand, tab: { id: active, url: target.url }, loadPatch, detail: { reason: target.kind } });
    }, { operation: "navigate", actualNetwork: loadPatch.actualNetwork });
    if (loadPatch.loadMode !== "blocked") markLoading(active);
    setTabs((tabs) => updateTabById(tabs, active, (tab) => ({ ...tab, url: target.url, title: target.title, heat: 0, ...loadPatch, secure })));
    setView("newtab");
    setCmd(false);
    setAutoHide(false);
    record(active, "newtab", target.url, target.title);
    if (target.kind === "bang") note("Searched " + target.bangName + " directly");
    else if (loadPatch.loadMode === "blocked") note("Nova Shield blocked this load before the page opened");
    else if (httpsUpgrade && requestedHttp) note("Upgraded to HTTPS — secure connection");
    sweep(adblock && isTrackedUrl(target.url) ? "good" : "ac");
  }, [active, adblock, emitEngineCommand, httpsUpgrade, markLoading, note, record, setAutoHide, setCmd, setTabs, setView, shieldSites, sweep]);

  return {
    activeHistory,
    activeTrail,
    canBack,
    canFwd,
    goHist,
    markLoading,
    navigate,
    reloadTab,
    selectTab,
  };
}
