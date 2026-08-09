export const MIN_SPLIT_RATIO = 0.22;
export const MAX_SPLIT_RATIO = 0.78;
export const DEFAULT_SPLIT_RATIO = 0.5;
export const MAX_SAVED_LAYOUTS_PER_SPACE = 8;

export function clampSplitRatio(ratio) {
  return Math.max(MIN_SPLIT_RATIO, Math.min(MAX_SPLIT_RATIO, ratio));
}

export function nudgeSplitRatio(ratio, delta) {
  return clampSplitRatio(ratio + delta);
}

export function selectSplitTarget(tabs, activeId, requestedId = null) {
  if (requestedId != null && tabs.some((tab) => tab.id === requestedId && tab.id !== activeId)) return requestedId;
  const nonNewTab = tabs.find((tab) => tab.id !== activeId && tab.url !== "nova://newtab");
  const fallback = nonNewTab || tabs.find((tab) => tab.id !== activeId);
  return fallback ? fallback.id : null;
}

export function toggleSplitState(currentSplitId, tabs, activeId, requestedId = null) {
  if (currentSplitId != null) {
    return { splitId: null, action: "closed" };
  }
  const splitId = selectSplitTarget(tabs, activeId, requestedId);
  return splitId == null
    ? { splitId: null, action: "unavailable" }
    : { splitId, action: "opened" };
}

export function assignPaneState(activeId, splitId, side, tabId) {
  if (splitId == null) return { activeId, splitId };
  if (tabId === activeId && tabId === splitId) return { activeId, splitId };
  if (side === 1) {
    if (tabId === splitId) return { activeId, splitId };
    if (tabId === activeId) return { activeId: splitId, splitId: tabId };
    return { activeId, splitId: tabId };
  }
  if (tabId === activeId) return { activeId, splitId };
  if (tabId === splitId) return { activeId: tabId, splitId: activeId };
  return { activeId: tabId, splitId };
}

export function closeSplitState(activeId, splitId, keep) {
  return {
    activeId: keep === "right" && splitId != null ? splitId : activeId,
    splitId: null,
  };
}

export function swapPanesState(activeId, splitId, ratio) {
  if (splitId == null) return null;
  return {
    activeId: splitId,
    splitId: activeId,
    ratio: 1 - ratio,
  };
}

export function sanitizeSplitId(splitId, activeId, tabs) {
  if (splitId == null) return null;
  if (splitId === activeId) return null;
  return tabs.some((tab) => tab.id === splitId) ? splitId : null;
}

function domainForTab(tab) {
  return tab.url.split("/")[0];
}

export function createSavedLayoutEntry(tabs, groups, activeId, splitId, ratio) {
  if (splitId == null) return null;
  const left = tabs.find((tab) => tab.id === activeId);
  const right = tabs.find((tab) => tab.id === splitId);
  if (!left || !right) return null;
  const groupName = left.group && left.group === right.group ? groups?.[left.group]?.name : null;
  return {
    name: groupName || `${domainForTab(left)} | ${domainForTab(right)}`,
    left: activeId,
    right: splitId,
    ratio,
    ld: domainForTab(left),
    rd: domainForTab(right),
  };
}

export function saveLayoutState(layouts, spaceId, entry, limit = MAX_SAVED_LAYOUTS_PER_SPACE) {
  if (!entry) return { layouts, had: false };
  const previous = layouts[spaceId] || [];
  const had = previous.some((layout) => layout.name === entry.name);
  return {
    had,
    layouts: {
      ...layouts,
      [spaceId]: [entry, ...previous.filter((layout) => layout.name !== entry.name)].slice(0, limit),
    },
  };
}

export function applySavedLayoutState(layouts, spaceId, index, tabs) {
  const layout = (layouts[spaceId] || [])[index];
  if (!layout) return null;
  const hasTab = (id) => tabs.some((tab) => tab.id === id);
  if (!hasTab(layout.left) || !hasTab(layout.right)) {
    return { unavailable: true, layout };
  }
  return {
    activeId: layout.left,
    splitId: layout.right,
    ratio: layout.ratio,
    layout,
  };
}

export function forgetSavedLayoutState(layouts, spaceId, index) {
  return {
    ...layouts,
    [spaceId]: (layouts[spaceId] || []).filter((_, itemIndex) => itemIndex !== index),
  };
}
