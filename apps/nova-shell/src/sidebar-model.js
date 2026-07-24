export function buildSidebarSections(tabs, groups = {}) {
  const pinned = [];
  const loose = [];
  const order = [];
  const seen = new Set();

  for (const tab of tabs) {
    if (tab.pin) {
      pinned.push(tab);
      continue;
    }
    if (tab.group && groups[tab.group]) {
      if (!seen.has(tab.group)) {
        seen.add(tab.group);
        order.push(tab.group);
      }
      continue;
    }
    loose.push(tab);
  }

  const sections = order.map((gid) => ({
    gid,
    group: groups[gid],
    members: tabs.filter((tab) => tab.group === gid),
  }));

  return {
    pinned,
    sections,
    loose,
    hasPinned: pinned.length > 0,
    hasLooseAfterGroups: sections.length > 0 && loose.length > 0,
  };
}

export function applySidebarRowDrop(tabs, tabId, action = {}) {
  const tab = tabs.find((item) => item.id === tabId);
  if (!tab) return tabs;

  const nextTabs = tabs.filter((item) => item.id !== tabId);
  if (action.join) {
    const groupId = action.join;
    const lastGroupIndex = nextTabs.map((item) => item.group).lastIndexOf(groupId);
    nextTabs.splice(lastGroupIndex + 1, 0, { ...tab, group: groupId });
    return nextTabs;
  }

  if (action.before != null) {
    const index = nextTabs.findIndex((item) => item.id === action.before);
    const targetGroup = index > -1 ? nextTabs[index].group : undefined;
    nextTabs.splice(index < 0 ? nextTabs.length : index, 0, { ...tab, group: targetGroup });
    return nextTabs;
  }

  nextTabs.push({ ...tab, group: undefined });
  return nextTabs;
}

export function applySidebarGroupMove(tabs, groupId, { anchorId = null, atEnd = false } = {}) {
  const block = tabs.filter((tab) => tab.group === groupId);
  if (!block.length) return tabs;

  const nextTabs = tabs.filter((tab) => tab.group !== groupId);
  let insertAt = nextTabs.length;

  if (!atEnd && anchorId != null) {
    if (typeof anchorId === "number") {
      const index = nextTabs.findIndex((tab) => tab.id === anchorId);
      if (index > -1) insertAt = index;
    } else {
      const targetGroupId = String(anchorId).slice(2);
      const index = nextTabs.findIndex((tab) => tab.group === targetGroupId);
      if (index > -1) insertAt = index;
    }
  }

  const pinnedCount = nextTabs.filter((tab) => tab.pin).length;
  if (insertAt < pinnedCount) insertAt = pinnedCount;
  nextTabs.splice(insertAt, 0, ...block);
  return nextTabs;
}
