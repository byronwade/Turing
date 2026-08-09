import { resolveAdblockDecision } from "./adblock-model.js";

export const INTERNAL_BROWSER_SCHEMES = ["nova://", "about:", "file:"];

export const LIVE_FRAME_HOSTS = new Set([
  "example.com",
  "en.wikipedia.org",
  "wikipedia.org",
  "www.wikipedia.org",
]);

export const DEFAULT_REAL_STRESS_URLS = [
  "https://example.com/",
  "https://en.wikipedia.org/wiki/Web_browser",
  "https://developer.mozilla.org/en-US/docs/Web/API/Window",
  "https://github.com/",
  "https://www.youtube.com/watch?v=jfKfPfyJRdk",
  "https://www.rust-lang.org/",
  "https://servo.org/",
  "https://www.wikipedia.org/",
];

const YOUTUBE_VIDEO_RE = /(?:youtube\.com\/watch\?(?:.*&)?v=|youtu\.be\/)([A-Za-z0-9_-]{11})/i;
const SIMPLE_HOST_PATH_RE = /^([A-Za-z0-9.-]+\.[A-Za-z]{2,})([/?#][^\s"]*)?$/;

export function isInternalBrowserUrl(url = "") {
  const raw = String(url || "").trim().toLowerCase();
  return INTERNAL_BROWSER_SCHEMES.some((scheme) => raw.startsWith(scheme));
}

export function normalizeBrowserAddress(url = "") {
  const raw = String(url || "").trim().replace(/"/g, "%22");
  if (!raw) return { displayUrl: "", href: null, origin: null, internal: true };
  if (isInternalBrowserUrl(raw)) {
    return { displayUrl: raw, href: raw, origin: raw.split("/")[0], internal: true };
  }
  if (!/^[a-z]+:\/\//i.test(raw)) {
    const simple = raw.match(SIMPLE_HOST_PATH_RE);
    if (simple) {
      const origin = simple[1].toLowerCase();
      const suffix = simple[2] || "";
      return {
        displayUrl: `${origin}${suffix}`,
        href: `https://${origin}${suffix || "/"}`,
        origin,
        internal: false,
      };
    }
  }
  const href = /^[a-z]+:\/\//i.test(raw) ? raw : `https://${raw}`;
  try {
    const parsed = new URL(href);
    const origin = parsed.hostname.toLowerCase();
    return {
      displayUrl: `${origin}${parsed.pathname === "/" ? "" : parsed.pathname}${parsed.search}${parsed.hash}`,
      href: parsed.href,
      origin,
      internal: false,
    };
  } catch {
    return {
      displayUrl: raw.replace(/^https?:\/\//i, ""),
      href: null,
      origin: null,
      internal: true,
    };
  }
}

function pathSuffixForHttpsHref(href, origin) {
  const prefix = `https://${origin}`;
  if (href?.startsWith(prefix)) return href.slice(prefix.length) || "/";
  const parsed = new URL(href);
  return `${parsed.pathname}${parsed.search}${parsed.hash}` || "/";
}

function hasLiveFrameHost(hosts, origin) {
  if (!origin) return false;
  if (!hosts) return false;
  if (typeof hosts.has === "function") return hosts.has(origin);
  if (Array.isArray(hosts)) return hosts.includes(origin);
  // hasOwnProperty, not a bare lookup: a plain object answers truthy for
  // inherited keys, so "https://constructor" would clear this allowlist and get
  // framed with scripts enabled.
  if (typeof hosts === "object") {
    return Object.prototype.hasOwnProperty.call(hosts, origin) && Boolean(hosts[origin]);
  }
  return false;
}

export function resolveBrowserLoadTarget(tabOrUrl, options = {}) {
  if (typeof tabOrUrl === "object" && tabOrUrl?.loadMode === "blocked") {
    const rawBlocked = tabOrUrl?.browserHref || tabOrUrl?.url || "";
    const blocked = normalizeBrowserAddress(rawBlocked);
    return {
      ...blocked,
      mode: "blocked",
      renderHref: null,
      actualNetwork: false,
      stressEligible: false,
      internal: true,
      blockedCategory: tabOrUrl.blockedCategory || "tracker",
      blockedReason: tabOrUrl.blockedReason || "shield",
    };
  }
  const raw = typeof tabOrUrl === "string" ? tabOrUrl : tabOrUrl?.browserHref || tabOrUrl?.url || "";
  const normalized = normalizeBrowserAddress(raw);
  if (normalized.internal) {
    return {
      ...normalized,
      mode: "internal",
      renderHref: null,
      actualNetwork: false,
      stressEligible: false,
    };
  }

  if (options.adblock) {
    // This resolves a top-level page load, so the shield judges it as a
    // document (host rules only) regardless of what the caller passed.
    const decision = resolveAdblockDecision(normalized.href, { ...options.adblock, resourceType: "document" });
    if (decision.action === "block") {
      return {
        ...normalized,
        mode: "blocked",
        renderHref: null,
        actualNetwork: false,
        stressEligible: false,
        internal: true,
        blockedCategory: decision.category,
        blockedReason: decision.reason,
      };
    }
  }

  const youtube = normalized.href.match(YOUTUBE_VIDEO_RE);
  if (youtube) {
    return {
      ...normalized,
      mode: "live-embed",
      renderHref: `https://www.youtube-nocookie.com/embed/${youtube[1]}?autoplay=0`,
      actualNetwork: true,
      stressEligible: true,
    };
  }

  const frameHosts = Object.prototype.hasOwnProperty.call(options, "liveFrameHosts")
    ? options.liveFrameHosts
    : LIVE_FRAME_HOSTS;
  if (hasLiveFrameHost(frameHosts, normalized.origin)) {
    const frameHost = normalized.origin === "wikipedia.org" ? "en.wikipedia.org" : normalized.origin;
    const suffix = pathSuffixForHttpsHref(normalized.href, normalized.origin);
    const path = suffix === "/" && frameHost === "en.wikipedia.org" ? "/wiki/Web_browser" : suffix;
    return {
      ...normalized,
      mode: "live-frame",
      renderHref: `https://${frameHost}${path}`,
      actualNetwork: true,
      stressEligible: true,
    };
  }

  return {
    ...normalized,
    mode: "native-required",
    renderHref: null,
    actualNetwork: true,
    stressEligible: true,
  };
}

export function buildNavigationLoadPatch(target, options = {}) {
  const load = resolveBrowserLoadTarget(target?.url || "", options);
  return {
    browserHref: load.href,
    browserOrigin: load.origin,
    loadMode: load.mode,
    actualNetwork: load.actualNetwork,
    status: load.mode === "blocked" ? "error" : "loading",
    lastNavigationKind: target?.kind || "url",
    blockedCategory: load.blockedCategory,
    blockedReason: load.blockedReason,
  };
}

export function buildBrowserSessionView({ tabs = [], activeTabId = null, maxActiveLoads = 1 } = {}) {
  const activeLimit = Math.max(1, Math.min(8, Number(maxActiveLoads || 1)));
  let activeLoads = 0;
  let totalExternalTabs = 0;
  let actualNetworkTabs = 0;
  let simulatedTabs = 0;
  let suspendedTabs = 0;
  const rows = new Array(tabs.length);
  let activeTab = null;
  for (let index = 0; index < tabs.length; index += 1) {
    if (tabs[index]?.id === activeTabId) {
      activeTab = tabs[index];
      break;
    }
  }
  const activeTarget = activeTab ? resolveBrowserLoadTarget(activeTab) : null;
  if (activeTarget && !activeTarget.internal) activeLoads = 1;

  for (let index = 0; index < tabs.length; index += 1) {
    const tab = tabs[index];
    const active = tab?.id === activeTabId;
    const target = active && activeTarget ? activeTarget : resolveBrowserLoadTarget(tab);
    const external = !target.internal;
    if (external) totalExternalTabs += 1;
    if (target.actualNetwork) actualNetworkTabs += 1;
    if (target.mode === "simulated") simulatedTabs += 1;
    const attachSurface = external && (active || (activeLoads < activeLimit && (tab?.pin || tab?.status === "loading")));
    if (attachSurface && !active) activeLoads += 1;
    const lifecycle = target.internal ? "internal" : attachSurface ? "attached" : "suspended";
    if (lifecycle === "suspended") suspendedTabs += 1;
    rows[index] = {
      id: tab?.id,
      url: tab?.url,
      title: tab?.title,
      origin: target.origin,
      href: target.href,
      mode: target.mode,
      renderHref: target.renderHref,
      actualNetwork: target.actualNetwork,
      lifecycle,
      attachSurface,
      active,
    };
  }

  return {
    rows,
    activeLoads,
    totalTabs: rows.length,
    totalExternalTabs,
    actualNetworkTabs,
    simulatedTabs,
    suspendedTabs,
  };
}

export function updateTabLoadStatus(tabs = [], tabId, status, detail = {}) {
  const allowed = new Set(["loading", "complete", "error", "suspended"]);
  if (!allowed.has(status)) return tabs;
  const has = (key) => Object.prototype.hasOwnProperty.call(detail, key);
  return tabs.map((tab) => {
    if (tab.id !== tabId) return tab;
    const next = { ...tab, status };
    if (status === "loading") {
      // A fresh attempt clears the previous outcome.
      next.loadMs = detail.loadMs;
      next.errorCode = detail.errorCode;
      return next;
    }
    // Otherwise keep what we know: suspending a tab (or any event that omits
    // these) must not erase how long the page took or why it failed.
    if (has("loadMs")) next.loadMs = detail.loadMs;
    if (has("errorCode")) next.errorCode = detail.errorCode;
    return next;
  });
}

export function statusForBrowserLoadAction(action = "") {
  switch (action) {
    case "start":
    case "resume":
      return "loading";
    case "finish":
      return "complete";
    case "fail":
      return "error";
    case "suspend":
      return "suspended";
    default:
      return null;
  }
}

export function applyBrowserLoadAction(tabs = [], tabId, action, detail = {}) {
  const status = statusForBrowserLoadAction(action);
  return status ? updateTabLoadStatus(tabs, tabId, status, detail) : tabs;
}

export function buildBrowserLoadCommand(action, { tab = {}, target = null, detail = {} } = {}) {
  const load = target || resolveBrowserLoadTarget(tab);
  const commandAction = String(action || "start");
  return {
    commandType: `browser.load.${commandAction}`,
    payload: {
      id: tab.id,
      href: load.internal ? undefined : load.href,
      origin: load.origin,
      mode: load.mode,
      actual_network: load.actualNetwork,
      lifecycle: detail.lifecycle,
      status: detail.status,
      duration_ms: detail.durationMs,
    },
  };
}

export function buildBrowserSurfaceCommand(action, { tab = {}, target = null, detail = {} } = {}) {
  const load = target || resolveBrowserLoadTarget(tab);
  const commandAction = action === "detach" ? "detach" : "attach";
  const lifecycle = commandAction === "attach"
    ? detail.lifecycle || "attached"
    : detail.lifecycle || "detached";
  return {
    commandType: `browser.surface.${commandAction}`,
    payload: {
      id: tab.id,
      href: load.internal ? undefined : load.href,
      origin: load.origin,
      mode: load.mode,
      actual_network: load.actualNetwork,
      lifecycle,
      status: detail.status,
      reason: detail.reason,
      force_reload: Boolean(detail.forceReload),
      rect: detail.rect,
    },
  };
}

export function buildRealTabStressPlan({ urls = DEFAULT_REAL_STRESS_URLS, count = 4, maxConcurrent = 4, mode = "navigation" } = {}) {
  const targetCount = Math.max(1, Math.min(1000, Math.floor(Number(count) || 1)));
  const concurrent = Math.max(1, Math.min(32, Math.floor(Number(maxConcurrent) || 4)));
  const candidates = urls
    .map((url) => resolveBrowserLoadTarget(url))
    .filter((target) => target.href && !target.internal && target.stressEligible);
  if (!candidates.length) {
    return { count: targetCount, maxConcurrent: concurrent, mode, tabs: [], batches: [], valid: false, reason: "no-real-urls" };
  }
  const tabs = Array.from({ length: targetCount }, (_, index) => {
    const target = candidates[index % candidates.length];
    return {
      id: index + 1,
      href: target.href,
      origin: target.origin,
      mode: target.mode,
      actualNetwork: true,
      operations: mode === "open" ? ["open"] : ["open", "activate", "reload", "back", "forward"],
    };
  });
  const batches = [];
  for (let i = 0; i < tabs.length; i += concurrent) {
    batches.push(tabs.slice(i, i + concurrent).map((tab) => tab.id));
  }
  return {
    count: targetCount,
    maxConcurrent: concurrent,
    mode,
    tabs,
    batches,
    valid: tabs.length === targetCount && tabs.every((tab) => tab.href && tab.actualNetwork),
    reason: "ok",
    inertTabs: tabs.filter((tab) => !tab.actualNetwork).length,
  };
}
