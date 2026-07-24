import { normalizeBrowserAddress } from "./browser-session-model.js";

export const DOWNLOAD_COMMAND_TYPES = Object.freeze({
  start: "library.download.start",
  pause: "library.download.pause",
  resume: "library.download.resume",
  cancel: "library.download.cancel",
  retry: "library.download.retry",
  remove: "library.download.remove",
  clear: "library.download.clear",
  show: "library.download.show",
});

const MAX_DOWNLOADS = 5000;
const MAX_NAME = 180;
// Download identity: ids often *are* the filename, so creation and lookup have
// to truncate at the same length or an item becomes unaddressable.
const MAX_DOWNLOAD_ID = MAX_NAME;
const MAX_ORIGIN = 255;
const MAX_PATH = 260;
const MAX_URL = 2048;
const DANGEROUS_EXTENSIONS = new Set([
  "app",
  "appx",
  "bat",
  "chm",
  "cmd",
  "com",
  "cpl",
  "dll",
  "dmg",
  "exe",
  "hta",
  "jar",
  "js",
  "jse",
  // .lnk and .url execute on double-click with no prompt on Windows, which is
  // the primary target here — they belong in this list more than most.
  "lnk",
  "msc",
  "msi",
  "msix",
  "pif",
  "ps1",
  "reg",
  "scf",
  "scr",
  "sh",
  "url",
  "vbe",
  "vbs",
  "wsf",
]);

function text(value, max = MAX_NAME) {
  return String(value || "").replace(/\s+/g, " ").trim().slice(0, max);
}

function bytes(value) {
  const number = Math.floor(Number(value || 0));
  return Number.isFinite(number) && number > 0 ? number : 0;
}

function extensionForName(name = "") {
  // Windows strips trailing dots, spaces and invalid characters when a file is
  // written, so "setup.exe." reaches disk as "setup.exe". Normalize the same
  // way before reading the extension, or those names slip past the
  // dangerous-extension block.
  const clean = String(name || "").split(/[?#]/)[0].replace(/[.\s:<>"|*?\\/]+$/, "");
  const dot = clean.lastIndexOf(".");
  if (dot < 0 || dot === clean.length - 1) return "";
  return clean.slice(dot + 1).toLowerCase();
}

// Reduce any suggested name to a bare filename. A server controls the URL, and
// percent-encoding survives decodeURIComponent: ".../..%2f..%2fStartup%2fx.exe"
// decodes to "../../Startup/x.exe". The name is handed to the host, so it must
// never carry a path.
function safeBasename(value) {
  const name = String(value || "").split(/[\\/]/).pop() || "";
  const cleaned = name.replace(/^\.+/, "").trim();
  return cleaned;
}

function filenameFromUrl(url) {
  try {
    const parsed = new URL(url);
    const last = parsed.pathname.split("/").filter(Boolean).pop();
    return safeBasename(decodeURIComponent(last || ""));
  } catch {
    return "";
  }
}

export function formatDownloadBytes(receivedBytes = 0, totalBytes = 0) {
  const received = bytes(receivedBytes);
  const total = bytes(totalBytes);
  const mb = (value) => `${(value / (1024 * 1024)).toFixed(1)} MB`;
  if (total > 0 && received > 0 && received < total) return `${mb(received)} of ${mb(total)}`;
  if (total > 0) return mb(total);
  if (received > 0) return mb(received);
  return "-";
}

export function downloadPercent(receivedBytes = 0, totalBytes = 0) {
  const received = bytes(receivedBytes);
  const total = bytes(totalBytes);
  if (!total) return 0;
  return Math.max(0, Math.min(100, Math.floor((received / total) * 100)));
}

export function normalizeDownloadRequest(input = {}, now = Date.now()) {
  const normalized = normalizeBrowserAddress(input.url || input.href || "");
  const href = normalized.href && normalized.href.length <= MAX_URL ? normalized.href : null;
  const fallbackName = href ? filenameFromUrl(href) : "";
  // A caller-supplied name gets the same basename treatment as one derived from
  // the URL, so neither can carry a directory component to the host.
  const suggestedName = text(safeBasename(input.suggestedName || input.filename || fallbackName) || "download");
  const origin = text(input.origin || normalized.origin || "", MAX_ORIGIN);
  const totalBytes = bytes(input.totalBytes || input.sizeBytes);
  const receivedBytes = Math.min(bytes(input.receivedBytes), totalBytes || Number.MAX_SAFE_INTEGER);
  const extension = extensionForName(suggestedName);
  const dangerous = DANGEROUS_EXTENSIONS.has(extension);
  const allowDangerous = input.allowDangerous === true;
  const blocked = dangerous && !allowDangerous;
  return {
    ok: Boolean(href && origin && suggestedName),
    id: text(input.id || `dl-${now}`, MAX_DOWNLOAD_ID),
    url: href,
    name: suggestedName,
    origin,
    extension,
    mime: text(input.mime || input.contentType || "application/octet-stream", 120),
    totalBytes,
    receivedBytes,
    status: blocked ? "blocked" : text(input.status || "active", 24),
    blocked,
    blockedReason: blocked ? "dangerous-file-type" : "",
    sourceTabId: Number.isFinite(Number(input.sourceTabId)) ? Math.floor(Number(input.sourceTabId)) : undefined,
    startedAt: new Date(now).toISOString(),
    targetPath: text(input.targetPath || "", MAX_PATH),
  };
}

export function createDownloadItem(input = {}, id = input.id, now = Date.now()) {
  const request = normalizeDownloadRequest({ ...input, id: id || input.id }, now);
  if (!request.ok) {
    return { ok: false, reason: "invalid-download-request", item: null };
  }
  const pct = downloadPercent(request.receivedBytes, request.totalBytes);
  const done = request.totalBytes > 0 && request.receivedBytes >= request.totalBytes && !request.blocked;
  const status = done ? "done" : request.status;
  return {
    ok: true,
    reason: request.blocked ? "blocked" : "created",
    item: {
      id: request.id,
      n: request.name,
      z: formatDownloadBytes(request.receivedBytes, request.totalBytes),
      d: request.origin,
      t: status === "active" ? "now" : request.startedAt,
      st: status,
      pct,
      url: request.url,
      mime: request.mime,
      receivedBytes: request.receivedBytes,
      totalBytes: request.totalBytes,
      blockedReason: request.blockedReason || undefined,
      sourceTabId: request.sourceTabId,
      targetPath: request.targetPath || undefined,
    },
  };
}

export function downloadHostCommand(action, item = {}, detail = {}) {
  const commandType = DOWNLOAD_COMMAND_TYPES[action];
  if (!commandType) return null;
  const payload = {
    id: text(detail.id || item.id || item.n, 80),
    name: text(item.n || detail.name, MAX_NAME),
    origin: text(item.d || detail.origin, MAX_ORIGIN),
    status: text(item.st || detail.status, 24),
    received_bytes: bytes(item.receivedBytes ?? detail.receivedBytes),
    total_bytes: bytes(item.totalBytes ?? detail.totalBytes),
    percent: downloadPercent(item.receivedBytes ?? detail.receivedBytes, item.totalBytes ?? detail.totalBytes),
    dangerous: item.st === "blocked" || detail.dangerous === true || Boolean(item.blockedReason),
    blocked_reason: text(item.blockedReason || detail.blockedReason, 80) || undefined,
    source_tab_id: Number.isFinite(Number(item.sourceTabId ?? detail.sourceTabId))
      ? Math.floor(Number(item.sourceTabId ?? detail.sourceTabId))
      : undefined,
  };
  return { commandType, payload };
}

function updateItem(item, patch) {
  const next = { ...item, ...patch };
  next.receivedBytes = bytes(next.receivedBytes);
  next.totalBytes = bytes(next.totalBytes);
  next.pct = downloadPercent(next.receivedBytes, next.totalBytes);
  next.z = formatDownloadBytes(next.receivedBytes, next.totalBytes);
  if (next.totalBytes > 0 && next.receivedBytes >= next.totalBytes && next.st === "active") {
    next.st = "done";
    next.pct = 100;
  }
  return next;
}

// Downloads are addressed by id or display name. The cache is keyed on array
// identity ALONE — an earlier version also accepted it whenever the length
// matched, which let updates land on an item that was no longer in the list.
// Callers own the array they pass (the shell hands in a copy); this function
// updates it in place, which is what keeps a 5000-item list cheap.
const downloadLookup = new WeakMap();

function buildDownloadLookup(items) {
  const map = new Map();
  for (let index = 0; index < items.length; index += 1) {
    const item = items[index];
    if (item?.id) map.set(item.id, item);
    if (item?.n) map.set(item.n, item);
  }
  downloadLookup.set(items, map);
  return map;
}

function lookupForItems(items) {
  if (!Array.isArray(items)) return new Map();
  return downloadLookup.get(items) || buildDownloadLookup(items);
}

// Resolve to a position, never to a bare object: anything the cache hands back
// is confirmed to still be in the array, and a stale miss rebuilds once.
function locateDownload(items, id) {
  if (!id || !Array.isArray(items)) return { index: -1, item: null, lookup: new Map() };
  const lookup = lookupForItems(items);
  const item = lookup.get(id);
  // A miss is authoritative: this map is kept in step with every mutation below.
  if (!item) return { index: -1, item: null, lookup };
  const index = items.indexOf(item);
  if (index >= 0) return { index, item, lookup };
  // Hit on something no longer in the array — the caller changed it underneath
  // us. Rebuild once rather than updating a detached object.
  const fresh = buildDownloadLookup(items);
  const refreshed = fresh.get(id);
  const freshIndex = refreshed ? items.indexOf(refreshed) : -1;
  return { index: freshIndex, item: freshIndex >= 0 ? refreshed : null, lookup: fresh };
}

export function applyDownloadEvent(items = [], event = {}) {
  // Must use the same limit the lookup is keyed on; truncating to 80 here while
  // items keep their full name made every 81+ character filename unaddressable,
  // so pause/resume/retry/remove silently did nothing.
  const id = text(event.id || event.name, MAX_DOWNLOAD_ID);
  const action = text(event.action || event.type, 32);
  if (action === "start") {
    const created = createDownloadItem(event, id || undefined, event.now || Date.now());
    if (!created.ok) return { items, changed: false, reason: created.reason };
    const existing = locateDownload(items, created.item.id);
    const lookup = existing.lookup;
    if (existing.index >= 0) {
      items.splice(existing.index, 1);
      if (existing.item.id) lookup.delete(existing.item.id);
      if (existing.item.n) lookup.delete(existing.item.n);
    }
    items.unshift(created.item);
    if (created.item.id) lookup.set(created.item.id, created.item);
    if (created.item.n) lookup.set(created.item.n, created.item);
    while (items.length > MAX_DOWNLOADS) {
      const removed = items.pop();
      if (removed?.id) lookup.delete(removed.id);
      if (removed?.n) lookup.delete(removed.n);
    }
    downloadLookup.set(items, lookup);
    return { items, changed: true, item: created.item, reason: created.reason };
  }
  const located = locateDownload(items, id);
  const index = located.index;
  if (index < 0) return { items, changed: false, reason: "not-found" };
  const item = located.item;
  let patch = null;
  if (action === "progress") patch = { st: "active", receivedBytes: event.receivedBytes, totalBytes: event.totalBytes ?? item.totalBytes };
  else if (action === "pause") patch = { st: "paused" };
  else if (action === "resume") patch = { st: "active" };
  else if (action === "retry") patch = { st: "active", receivedBytes: 0, error: "" };
  else if (action === "cancel") patch = { st: "canceled" };
  else if (action === "fail") patch = { st: "failed", error: text(event.error, 120) || "download-failed" };
  else if (action === "complete") patch = { st: "done", receivedBytes: event.totalBytes ?? item.totalBytes ?? item.receivedBytes, totalBytes: event.totalBytes ?? item.totalBytes };
  else if (action === "remove") {
    items.splice(index, 1);
    if (item.id) located.lookup.delete(item.id);
    if (item.n) located.lookup.delete(item.n);
    return { items, changed: true, reason: "removed" };
  }
  if (!patch) return { items, changed: false, reason: "unknown-action" };
  // Replace rather than mutate in place: the old object may still be referenced
  // by a previous snapshot, and rewriting it would retroactively change history.
  const nextItem = updateItem(item, patch);
  items[index] = nextItem;
  if (nextItem.id) located.lookup.set(nextItem.id, nextItem);
  if (nextItem.n) located.lookup.set(nextItem.n, nextItem);
  return { items, changed: true, item: nextItem, reason: action };
}

export function clearInactiveDownloads(items = []) {
  return items.filter((item) => item.st === "active" || item.st === "paused");
}
