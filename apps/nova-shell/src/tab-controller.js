import { useCallback, useState } from "react";
import {
  buildBrowserLoadCommand,
  buildBrowserSurfaceCommand,
  buildNavigationLoadPatch,
} from "./browser-session-model.js";
import { adblockOptionsForUrl } from "./navigation-controller.js";
import { measureShellLoadDispatch } from "./load-performance.js";
import {
  agentOpenTabState,
  closeAllTabsState,
  closeTabState,
  createNewTab,
  createOpenedTab,
  duplicateTabState,
  forgetTabScrollMemory,
  removeTabHistory,
  reopenTabState,
} from "./tab-model.js";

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

function emitFreshBrowserLoad(emitEngineCommand, tab, loadPatch, reason, detail = {}) {
  const target = browserCommandTargetFromPatch(loadPatch);
  const lifecycle = detail.lifecycle || "attached";
  measureShellLoadDispatch(`shell.load.dispatch.${reason}`, () => {
    emitEngineCommand("tabs.create", {
      id: tab.id,
      url: tab.browserHref || tab.url,
      source: reason,
      opener_id: detail.openerId,
      reopened_index: detail.reopenedIndex,
    });
    emitAttachedBrowserSurface(emitEngineCommand, tab, target, {
      lifecycle,
      status: "loading",
      reason,
    });
    if (target.actualNetwork) {
      const loadCommand = buildBrowserLoadCommand("start", {
        tab,
        target,
        detail: { lifecycle, status: "loading" },
      });
      emitEngineCommand(loadCommand.commandType, loadCommand.payload);
    }
  }, { operation: reason, actualNetwork: target.actualNetwork });
}

export function useTabLifecycleController({
  activeRef,
  closeRef,
  closedRef,
  createId,
  dirtyRef,
  emitEngineCommand,
  newTabTitle,
  note,
  record,
  scrollMem,
  setActive,
  setCmd,
  setConfirmClose,
  setCtx,
  setLastSession,
  setNotice,
  setSplitId,
  setTabs,
  setTabHistories,
  setView,
  sweep,
  tabsRef,
  adblock = false,
  shieldSites,
}) {
  const [closingIds] = useState(() => new Set());

  const performClose = useCallback((id) => {
    setTabHistories((histories) => removeTabHistory(histories, id));
    const freshId = createId();
    setTabs((tabs) => {
      const next = closeTabState(tabs, id, activeRef.current, freshId, { title: newTabTitle });
      if (!next) return tabs;
      closedRef.current.push(next.closedTab);
      if (closedRef.current.length > 20) closedRef.current.shift();
      forgetTabScrollMemory(scrollMem.current, id);
      if (next.activeTabId !== activeRef.current || next.createdFreshTab) {
        setActive(next.activeTabId);
        setView("newtab");
      }
      return next.tabs;
    });
  }, [activeRef, closedRef, createId, newTabTitle, scrollMem, setActive, setTabHistories, setTabs, setView]);

  const closeTab = useCallback((id, event) => {
    if (event) event.stopPropagation();
    const tab = tabsRef.current.find((item) => item.id === id);
    if (!tab) return;
    emitEngineCommand("tabs.close.request", { id, url: tab.url });
    if (tab.pin) {
      note("Pinned - unpin to close");
      return;
    }
    if (dirtyRef.current[id]) {
      note("You have unsaved typing here", [
        { label: "Close anyway", fn: () => { dirtyRef.current[id] = false; setNotice(null); closeRef.current(id); } },
        { label: "Keep", fn: () => setNotice(null) },
      ]);
      return;
    }
    performClose(id);
  }, [closeRef, dirtyRef, emitEngineCommand, note, performClose, setNotice, tabsRef]);

  const reopenTab = useCallback(() => {
    const index = closedRef.current.length - 1;
    const closedTab = closedRef.current[index];
    const loadPatch = buildNavigationLoadPatch({ kind: "reopen", url: closedTab?.url || "" });
    const next = reopenTabState(closedRef.current, index, createId(), loadPatch);
    if (!next) {
      note("Nothing to reopen");
      return;
    }
    emitFreshBrowserLoad(emitEngineCommand, next.tab, loadPatch, "reopen", { reopenedIndex: index });
    closedRef.current = next.closedTabs;
    setTabs((tabs) => [...tabs, next.tab]);
    setActive(next.tab.id);
    setView("newtab");
    record(next.tab.id, "newtab", next.tab.url, next.tab.title);
    note(`Reopened "${(next.tab.label || next.tab.title).slice(0, 32)}"`);
    sweep();
  }, [closedRef, createId, emitEngineCommand, note, record, setActive, setTabs, setView, sweep]);

  const addTab = useCallback(() => {
    const id = createId();
    const tab = createNewTab(id, { title: newTabTitle });
    emitEngineCommand("tabs.create", { id, url: tab.url });
    setTabs((tabs) => [...tabs, tab]);
    setActive(id);
    setView("newtab");
    record(id, "newtab", tab.url, tab.title);
  }, [createId, emitEngineCommand, newTabTitle, record, setActive, setTabs, setView]);

  const duplicateTab = useCallback((id) => {
    const sourceTab = tabsRef.current.find((tab) => tab.id === id);
    const loadPatch = buildNavigationLoadPatch({ kind: "duplicate", url: sourceTab?.url || "" });
    const next = duplicateTabState(tabsRef.current, id, createId(), loadPatch);
    if (!next) return;
    emitFreshBrowserLoad(emitEngineCommand, next.tab, loadPatch, "duplicate", { openerId: id });
    setTabs(next.tabs);
    setActive(next.tab.id);
    setView("newtab");
    record(next.tab.id, "newtab", next.tab.url, next.tab.title);
    setCtx(null);
    sweep();
  }, [createId, emitEngineCommand, record, setActive, setCtx, setTabs, setView, sweep, tabsRef]);

  const reopenAt = useCallback((index) => {
    const closedTab = closedRef.current[index];
    const loadPatch = buildNavigationLoadPatch({ kind: "reopen", url: closedTab?.url || "" });
    const next = reopenTabState(closedRef.current, index, createId(), loadPatch);
    if (!next) return;
    emitFreshBrowserLoad(emitEngineCommand, next.tab, loadPatch, "reopen", { reopenedIndex: index });
    closedRef.current = next.closedTabs;
    setTabs((tabs) => [...tabs, next.tab]);
    setActive(next.tab.id);
    setView("newtab");
    record(next.tab.id, "newtab", next.tab.url, next.tab.title);
    setCmd(false);
    sweep();
  }, [closedRef, createId, emitEngineCommand, record, setActive, setCmd, setTabs, setView, sweep]);

  const closeAllTabs = useCallback(() => {
    const next = closeAllTabsState(tabsRef.current, createId(), { title: newTabTitle });
    setLastSession(next.lastSession);
    setTabs(next.tabs);
    setActive(next.activeTabId);
    setView("newtab");
    setConfirmClose(false);
    setSplitId(null);
  }, [createId, newTabTitle, setActive, setConfirmClose, setLastSession, setSplitId, setTabs, setView, tabsRef]);

  const openInNew = useCallback((url) => {
    // Same shield decision as navigate/reload/history — without this, a URL the
    // address bar refuses to load opened normally via "open in new tab".
    const loadPatch = buildNavigationLoadPatch(
      { kind: "open-new", url },
      adblockOptionsForUrl(url, adblock, shieldSites || {}),
    );
    const tab = createOpenedTab(createId(), url, loadPatch);
    const loadCommand = buildBrowserLoadCommand("start", {
      tab,
      target: browserCommandTargetFromPatch(loadPatch),
      detail: { lifecycle: "attached", status: "loading" },
    });
    measureShellLoadDispatch("shell.load.dispatch.open-new", () => {
      emitEngineCommand("tabs.create", { id: tab.id, url: tab.browserHref || tab.url });
      emitAttachedBrowserSurface(emitEngineCommand, tab, browserCommandTargetFromPatch(loadPatch), {
        lifecycle: "attached",
        status: "loading",
        reason: "open-new",
      });
      emitEngineCommand(loadCommand.commandType, loadCommand.payload);
    }, { operation: "open-new", actualNetwork: loadPatch.actualNetwork });
    setTabs((tabs) => [...tabs, tab]);
    setActive(tab.id);
    setView("newtab");
    setCmd(false);
    record(tab.id, "newtab", tab.url, tab.title);
    sweep();
  }, [adblock, shieldSites, createId, emitEngineCommand, record, setActive, setCmd, setTabs, setView, sweep]);

  const agentOpen = useCallback((url) => {
    const next = agentOpenTabState(tabsRef.current, url, createId() + Math.floor(Math.random() * 100));
    if (!next) return;
    const loadPatch = buildNavigationLoadPatch({ kind: "agent-open", url });
    const tab = { ...next.tab, ...loadPatch };
    const loadCommand = buildBrowserLoadCommand("start", {
      tab,
      target: browserCommandTargetFromPatch(loadPatch),
      detail: { lifecycle: "suspended", status: "loading" },
    });
    measureShellLoadDispatch("shell.load.dispatch.agent-open", () => {
      emitEngineCommand("tabs.create", { id: tab.id, url: tab.browserHref || tab.url, source: "agent" });
      emitEngineCommand(loadCommand.commandType, loadCommand.payload);
    }, { operation: "agent-open", actualNetwork: loadPatch.actualNetwork });
    setTabs((tabs) => [...tabs, tab]);
    note("Agent opened " + next.domain + " - background tab, scoped");
  }, [createId, emitEngineCommand, note, setTabs, tabsRef]);

  return {
    addTab,
    agentOpen,
    closeAllTabs,
    closeTab,
    closingIds,
    duplicateTab,
    openInNew,
    performClose,
    reopenAt,
    reopenTab,
  };
}
