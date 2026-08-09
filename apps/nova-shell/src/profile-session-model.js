import { createSettingsFlags } from "./settings-model.js";
import { MAX_SITE_ZOOM, MIN_SITE_ZOOM, normalizeShieldLevel } from "./site-controls-model.js";
import { NEW_TAB_URL, tabHistoriesFor } from "./tab-model.js";

export const PROFILE_SESSION_SCHEMA_VERSION = 1;
export const PROFILE_SESSION_STORAGE_KEY = "turing.nova.profileSession.v1";
// Tiny, unversioned mirror of the persisted theme so the anti-FOUC boot script
// in index.html can paint the correct theme without parsing the full session
// blob or coupling to its schema. Kept in sync by saveProfileSessionSnapshot.
export const BOOT_THEME_STORAGE_KEY = "turing.nova.bootTheme";

const MAX_TABS = 1000;
const MAX_HISTORY_PER_TAB = 64;
const MAX_TEXT = 240;
const MAX_URL = 2048;
const MAX_MAP_ENTRIES = 500;
const MAX_LIBRARY_ITEMS = 5000;
const MAX_NOTES_BYTES = 32000;
const MAX_SAVED_JSON_BYTES = 1024 * 1024;

function text(value, max = MAX_TEXT) {
  return String(value || "").replace(/\s+/g, " ").trim().slice(0, max);
}

// JSON.parse materializes "__proto__" as a real own property, so a stored
// snapshot can carry one. Assigning it back onto a plain object walks the
// Object.prototype setter instead of creating a key: the entry then answers
// lookups (a site permission would resolve to "allow") while Object.keys and
// JSON.stringify show nothing, so the UI cannot display or revoke it.
const UNSAFE_MAP_KEYS = new Set(["__proto__", "constructor", "prototype"]);

function objectEntries(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return [];
  return Object.entries(value).filter(([key]) => !UNSAFE_MAP_KEYS.has(key));
}

function safeUrl(value) {
  const raw = text(value, MAX_URL);
  if (!raw) return "";
  if (raw.startsWith("nova://private")) return "";
  if (/[\u0000-\u001f]/u.test(raw)) return "";
  return raw;
}

function sanitizeTab(tab) {
  if (!tab || tab.private || tab.incognito) return null;
  const url = safeUrl(tab.url || tab.browserHref);
  if (!url) return null;
  const id = Math.floor(Number(tab.id));
  if (!Number.isFinite(id) || id <= 0) return null;
  return {
    id,
    title: text(tab.title || tab.label || url),
    url,
    secure: tab.secure !== false,
    heat: Math.max(0, Math.min(9, Math.floor(Number(tab.heat || 0)))),
    group: text(tab.group, 80) || undefined,
    pin: Boolean(tab.pin) || undefined,
    audio: tab.audio === "muted" || tab.audio === true ? tab.audio : undefined,
    status: tab.status === "loading" || tab.status === "error" || tab.status === "suspended" ? tab.status : undefined,
    browserHref: safeUrl(tab.browserHref) || undefined,
    browserOrigin: text(tab.browserOrigin, 255) || undefined,
    loadMode: text(tab.loadMode, 64) || undefined,
    actualNetwork: typeof tab.actualNetwork === "boolean" ? tab.actualNetwork : undefined,
    blockedCategory: text(tab.blockedCategory, 64) || undefined,
    blockedReason: text(tab.blockedReason, 128) || undefined,
  };
}

function sanitizeHistoryEntry(entry) {
  const url = safeUrl(entry?.url);
  if (!url) return null;
  return {
    url,
    title: text(entry?.title || url),
  };
}

function sanitizeTabHistories(histories, tabs) {
  const allowedIds = new Set(tabs.map((tab) => String(tab.id)));
  const next = {};
  for (const [id, history] of objectEntries(histories).slice(0, MAX_TABS)) {
    if (!allowedIds.has(String(id))) continue;
    // The saved index points into the ORIGINAL stack, so it has to be rebased
    // through the same drop+truncate the entries go through. Merely clamping it
    // (the previous behaviour) silently pointed at a different page, so back and
    // forward after a session restore landed somewhere else entirely.
    const rawStack = Array.isArray(history?.stack) ? history.stack : [];
    const kept = [];
    for (let position = 0; position < rawStack.length; position += 1) {
      const entry = sanitizeHistoryEntry(rawStack[position]);
      if (entry) kept.push({ entry, position });
    }
    const windowed = kept.slice(-MAX_HISTORY_PER_TAB);
    if (!windowed.length) continue;
    const requested = Math.max(0, Math.floor(Number(history?.i ?? rawStack.length - 1)) || 0);
    let index = -1;
    for (let slot = 0; slot < windowed.length; slot += 1) {
      if (windowed[slot].position <= requested) index = slot;
    }
    // Everything at or before the saved position was dropped: start at the
    // oldest surviving entry rather than guessing forward.
    if (index === -1) index = 0;
    next[id] = { stack: windowed.map((item) => item.entry), i: index };
  }
  return Object.keys(next).length ? next : tabHistoriesFor(tabs);
}

function sanitizeShieldSites(value) {
  const next = {};
  for (const [domain, level] of objectEntries(value).slice(0, MAX_MAP_ENTRIES)) {
    const host = text(domain, 255).toLowerCase();
    const normalized = normalizeShieldLevel(level);
    if (host && normalized !== "standard") next[host] = normalized;
  }
  return next;
}

function sanitizeStringMap(value, maxValueLength = MAX_TEXT) {
  const next = {};
  for (const [key, item] of objectEntries(value).slice(0, MAX_MAP_ENTRIES)) {
    const safeKey = text(key, 255);
    const safeValue = text(item, maxValueLength);
    if (safeKey && safeValue) next[safeKey] = safeValue;
  }
  return next;
}

function sanitizeObjectMap(value) {
  const next = {};
  for (const [key, item] of objectEntries(value).slice(0, MAX_MAP_ENTRIES)) {
    const safeKey = text(key, 255);
    if (!safeKey || !item || typeof item !== "object" || Array.isArray(item)) continue;
    next[safeKey] = JSON.parse(JSON.stringify(item));
  }
  return next;
}

// Domain -> number maps (e.g. per-site zoom). sanitizeObjectMap drops these
// because it only keeps object values, so numeric maps need their own guard.
// Defaults to the shared site-zoom bounds so persisted zoom stays in one domain.
function sanitizeNumberMap(value, min = MIN_SITE_ZOOM, max = MAX_SITE_ZOOM) {
  const next = {};
  for (const [key, item] of objectEntries(value).slice(0, MAX_MAP_ENTRIES)) {
    const safeKey = text(key, 255);
    const num = Number(item);
    if (!safeKey || !Number.isFinite(num)) continue;
    next[safeKey] = Math.min(max, Math.max(min, num));
  }
  return next;
}

function sanitizeArray(value, maxItems = MAX_LIBRARY_ITEMS) {
  if (!Array.isArray(value)) return [];
  return value
    .slice(0, maxItems)
    .map((item) => (item && typeof item === "object" ? JSON.parse(JSON.stringify(item)) : null))
    .filter(Boolean);
}

function sanitizeSpaces(value) {
  const spaces = sanitizeArray(value, 64)
    .map((space) => ({
      id: text(space.id, 80),
      name: text(space.name, 80),
      tint: /^#[0-9a-f]{6}$/i.test(String(space.tint || "")) ? space.tint : "#2e8dff",
    }))
    .filter((space) => space.id && space.name);
  return spaces.length ? spaces : [];
}

function sanitizeNotes(value) {
  const next = {};
  for (const [key, item] of objectEntries(value).slice(0, MAX_MAP_ENTRIES)) {
    const safeKey = text(key, 255);
    const note = String(item || "").slice(0, MAX_NOTES_BYTES);
    if (safeKey && note) next[safeKey] = note;
  }
  return next;
}

export function createProfileSessionSnapshot(state = {}, now = Date.now()) {
  const tabs = (Array.isArray(state.tabs) ? state.tabs : [])
    .map(sanitizeTab)
    .filter(Boolean)
    .slice(0, MAX_TABS);
  const safeTabs = tabs.length ? tabs : [{ id: 1, title: "Nova - New Tab", url: NEW_TAB_URL, secure: true, heat: 0 }];
  const requestedActiveTabId = Math.floor(Number(state.activeTabId));
  const activeTabId = safeTabs.some((tab) => tab.id === requestedActiveTabId) ? requestedActiveTabId : safeTabs[0].id;
  const tabHistories = sanitizeTabHistories(state.tabHistories, safeTabs);
  return {
    schema_version: PROFILE_SESSION_SCHEMA_VERSION,
    saved_at: new Date(now).toISOString(),
    activeTabId,
    tabs: safeTabs,
    tabHistories,
    flags: createSettingsFlags(state.flags),
    shieldSites: sanitizeShieldSites(state.shieldSites),
    sitePerms: sanitizeObjectMap(state.sitePerms),
    zoomMap: sanitizeNumberMap(state.zoomMap),
    bookmarks: sanitizeArray(state.bookmarks),
    reading: sanitizeArray(state.reading),
    notesBySpace: sanitizeNotes(state.notesBySpace),
    layouts: sanitizeObjectMap(state.layouts),
    groups: sanitizeObjectMap(state.groups),
    spaces: sanitizeSpaces(state.spaces),
    spaceId: text(state.spaceId, 80) || "work",
    profileName: text(state.profileName || "Byron", 80),
    theme: text(state.theme || "light", 24),
    themeId: text(state.themeId || "turing-light", 80),
    density: text(state.density || "cozy", 24),
    tabPosition: text(state.tabPosition || "top", 24),
    chromeLayout: text(state.chromeLayout || "normal", 24),
    summary: {
      tabs: safeTabs.length,
      histories: Object.keys(tabHistories).length,
      bookmarks: sanitizeArray(state.bookmarks).length,
      reading: sanitizeArray(state.reading).length,
      privateTabsDropped: Math.max(0, (Array.isArray(state.tabs) ? state.tabs.length : 0) - tabs.length),
    },
  };
}

export function serializeProfileSession(snapshot) {
  const textValue = JSON.stringify(snapshot);
  if (textValue.length > MAX_SAVED_JSON_BYTES) {
    throw new Error("profile-session-too-large");
  }
  return textValue;
}

export function saveProfileSessionSnapshot(storage, state = {}, options = {}) {
  if (!storage || typeof storage.setItem !== "function") {
    return { ok: false, reason: "storage-unavailable" };
  }
  try {
    const snapshot = createProfileSessionSnapshot(state, options.now || Date.now());
    storage.setItem(options.key || PROFILE_SESSION_STORAGE_KEY, serializeProfileSession(snapshot));
    try {
      storage.setItem(BOOT_THEME_STORAGE_KEY, snapshot.theme === "dark" ? "dark" : "light");
    } catch {
      // Best-effort boot hint; a failure here must not fail the session save.
    }
    return { ok: true, snapshot, reason: "saved" };
  } catch (error) {
    return { ok: false, reason: error?.message || "save-failed" };
  }
}

export function loadProfileSessionSnapshot(storage, options = {}) {
  if (!storage || typeof storage.getItem !== "function") {
    return { ok: false, reason: "storage-unavailable", snapshot: null };
  }
  try {
    const raw = storage.getItem(options.key || PROFILE_SESSION_STORAGE_KEY);
    if (!raw) return { ok: false, reason: "empty", snapshot: null };
    if (String(raw).length > MAX_SAVED_JSON_BYTES) return { ok: false, reason: "too-large", snapshot: null };
    const parsed = JSON.parse(raw);
    if (parsed?.schema_version !== PROFILE_SESSION_SCHEMA_VERSION) {
      return { ok: false, reason: "schema-mismatch", snapshot: null };
    }
    const snapshot = createProfileSessionSnapshot(parsed, Date.parse(parsed.saved_at) || Date.now());
    return { ok: true, reason: "loaded", snapshot };
  } catch {
    return { ok: false, reason: "corrupt", snapshot: null };
  }
}

export function clearProfileSessionSnapshot(storage, options = {}) {
  if (!storage || typeof storage.removeItem !== "function") return { ok: false, reason: "storage-unavailable" };
  try {
    storage.removeItem(options.key || PROFILE_SESSION_STORAGE_KEY);
    return { ok: true, reason: "cleared" };
  } catch (error) {
    return { ok: false, reason: error?.message || "clear-failed" };
  }
}
