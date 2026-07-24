export const PRIVATE_TAB_URL = "nova://private";
export const PRIVATE_TAB_TITLE = "Private Tab";

export function activeSiteForTab(tab) {
  const url = String(tab?.url || "");
  if (!url || url.startsWith("nova://")) return null;
  return url.split("/")[0].toLowerCase();
}

export function normalizeBrowserUrl(url) {
  const raw = String(url || "").trim();
  if (!raw || raw.startsWith("nova://")) return null;
  if (/^[a-z]+:\/\//i.test(raw)) return raw.replace(/"/g, "%22");
  return `https://${raw.replace(/"/g, "%22")}`;
}

export function buildCurlCommand(tab) {
  const url = normalizeBrowserUrl(tab?.url);
  if (!url) return null;
  return `curl.exe -L "${url}"`;
}

export function createPrivateTab(id, overrides = {}) {
  return {
    id,
    title: PRIVATE_TAB_TITLE,
    url: PRIVATE_TAB_URL,
    secure: true,
    heat: 0,
    private: true,
    ...overrides,
  };
}

export function clearCurrentSiteData({ tab, perms = {}, boosts = {}, shieldSites = {}, zoomMap = {} } = {}) {
  const domain = activeSiteForTab(tab);
  if (!domain) {
    return {
      domain: null,
      changed: false,
      perms,
      boosts,
      shieldSites,
      zoomMap,
      payload: { domain: null, cleared: false },
    };
  }
  const nextPerms = { ...perms };
  const nextBoosts = { ...boosts };
  const nextShieldSites = { ...shieldSites };
  const nextZoomMap = { ...zoomMap };
  const cleared = {
    permissions: Object.prototype.hasOwnProperty.call(nextPerms, domain),
    boost: Object.prototype.hasOwnProperty.call(nextBoosts, domain),
    shield: Object.prototype.hasOwnProperty.call(nextShieldSites, domain),
    zoom: Object.prototype.hasOwnProperty.call(nextZoomMap, domain),
  };
  delete nextPerms[domain];
  delete nextBoosts[domain];
  delete nextShieldSites[domain];
  delete nextZoomMap[domain];
  return {
    domain,
    changed: Object.values(cleared).some(Boolean),
    perms: nextPerms,
    boosts: nextBoosts,
    shieldSites: nextShieldSites,
    zoomMap: nextZoomMap,
    payload: { domain, cleared },
  };
}
