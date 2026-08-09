import { parseNovaUrl } from "./url-model.js";

export const SITE_PERMISSION_VALUES = Object.freeze(["allow", "ask", "block"]);

export const SITE_PERMISSION_DEFS = Object.freeze([
  { id: "camera", label: "Camera", defaultValue: "ask", aliases: Object.freeze(["cam", "Camera"]) },
  { id: "microphone", label: "Microphone", defaultValue: "ask", aliases: Object.freeze(["mic", "Microphone"]) },
  { id: "location", label: "Location", defaultValue: "block", aliases: Object.freeze(["loc", "Location"]) },
  { id: "notifications", label: "Notifications", defaultValue: "block", aliases: Object.freeze(["Notifications"]) },
  { id: "motionSensors", label: "Motion sensors", defaultValue: "ask", aliases: Object.freeze(["motion", "Motion sensors"]) },
]);

export const SITE_SHIELD_LEVELS = Object.freeze([
  Object.freeze(["standard", "Standard", "Blocks ads and cross-site trackers. Sites keep working."]),
  Object.freeze(["strict", "Strict", "Adds fingerprint randomising and first-party isolation. May break a few sites."]),
  Object.freeze(["off", "Off", "No filtering on this site."]),
]);

export const MIN_SITE_ZOOM = 0.5;
export const MAX_SITE_ZOOM = 2;
export const SITE_ZOOM_STEP = 0.1;

const PERMISSION_BY_ALIAS = new Map();
for (const def of SITE_PERMISSION_DEFS) {
  PERMISSION_BY_ALIAS.set(def.id.toLowerCase(), def);
  PERMISSION_BY_ALIAS.set(def.label.toLowerCase(), def);
  for (const alias of def.aliases) PERMISSION_BY_ALIAS.set(String(alias).toLowerCase(), def);
}

// The identity key a site's permissions, shield level and zoom are stored
// under. Delegates to the one parser so it cannot disagree with the code that
// reads those values back — the previous fallback returned the raw string for
// anything unparseable, which bucketed "javascript:alert(1)" and a url-less tab
// (stringified to "[object object]") as if they were sites.
export function normalizeSiteDomain(input) {
  return parseNovaUrl(input).host || null;
}

export function permissionDefFor(key) {
  return PERMISSION_BY_ALIAS.get(String(key || "").toLowerCase()) || null;
}

export function normalizePermissionValue(value, fallback = "ask") {
  const normalized = String(value || "").toLowerCase();
  return SITE_PERMISSION_VALUES.includes(normalized) ? normalized : fallback;
}

export function permissionValueFor(perms = {}, domain, permissionKey) {
  const def = permissionDefFor(permissionKey);
  if (!def || !domain) return normalizePermissionValue(undefined);
  const row = perms[domain] || {};
  const raw = row[def.id] ?? row[def.label] ?? def.aliases.map((alias) => row[alias]).find((value) => value !== undefined);
  return normalizePermissionValue(raw, def.defaultValue);
}

export function setSitePermissionState(perms = {}, domainInput, permissionKey, value) {
  const domain = normalizeSiteDomain(domainInput);
  const def = permissionDefFor(permissionKey);
  if (!domain || !def) return perms;
  const nextValue = normalizePermissionValue(value, def.defaultValue);
  const current = perms[domain] || {};
  const nextDomain = { ...current, [def.id]: nextValue };
  for (const alias of [def.label, ...def.aliases]) delete nextDomain[alias];
  return { ...perms, [domain]: nextDomain };
}

export function normalizeSiteZoom(value) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return 1;
  return Math.min(MAX_SITE_ZOOM, Math.max(MIN_SITE_ZOOM, Math.round(numeric * 100) / 100));
}

export function setSiteZoomState(zoomMap = {}, domainInput, value) {
  const domain = normalizeSiteDomain(domainInput);
  if (!domain) return zoomMap;
  const nextZoom = normalizeSiteZoom(value);
  const next = { ...zoomMap };
  if (Math.abs(nextZoom - 1) < 0.001) delete next[domain];
  else next[domain] = nextZoom;
  return next;
}

export function stepSiteZoomState(zoomMap = {}, domainInput, direction, step = SITE_ZOOM_STEP) {
  const domain = normalizeSiteDomain(domainInput);
  if (!domain) return zoomMap;
  const current = normalizeSiteZoom(zoomMap[domain] ?? 1);
  const delta = direction === "out" || direction < 0 ? -Math.abs(step) : Math.abs(step);
  return setSiteZoomState(zoomMap, domain, current + delta);
}

export function normalizeShieldLevel(value) {
  const level = String(value || "").toLowerCase();
  return SITE_SHIELD_LEVELS.some(([id]) => id === level) ? level : "standard";
}

export function setSiteShieldState(shieldSites = {}, domainInput, value) {
  const domain = normalizeSiteDomain(domainInput);
  if (!domain) return shieldSites;
  const level = normalizeShieldLevel(value);
  const next = { ...shieldSites };
  if (level === "standard") delete next[domain];
  else next[domain] = level;
  return next;
}

export function toggleSiteShieldState(shieldSites = {}, domainInput) {
  const domain = normalizeSiteDomain(domainInput);
  if (!domain) return shieldSites;
  const current = normalizeShieldLevel(shieldSites[domain]);
  return setSiteShieldState(shieldSites, domain, current === "off" ? "standard" : "off");
}

export function buildSiteControlsView({ tab = null, domain = null, perms = {}, shieldSites = {}, zoomMap = {}, boosts = {} } = {}) {
  const site = normalizeSiteDomain(domain || tab);
  const zoom = normalizeSiteZoom(site ? zoomMap[site] ?? 1 : 1);
  const shieldLevel = normalizeShieldLevel(site ? shieldSites[site] : "standard");
  const shieldInfo = SITE_SHIELD_LEVELS.find(([id]) => id === shieldLevel) || SITE_SHIELD_LEVELS[0];
  return {
    domain: site,
    disabled: !site,
    zoom: {
      value: zoom,
      label: `${Math.round(zoom * 100)}%`,
      canDecrease: zoom > MIN_SITE_ZOOM,
      canIncrease: zoom < MAX_SITE_ZOOM,
      min: MIN_SITE_ZOOM,
      max: MAX_SITE_ZOOM,
      step: SITE_ZOOM_STEP,
    },
    shield: {
      level: shieldLevel,
      label: shieldInfo[1],
      description: shieldInfo[2],
      off: shieldLevel === "off",
    },
    boosted: Boolean(site && boosts[site]),
    permissions: SITE_PERMISSION_DEFS.map((def) => ({
      id: def.id,
      label: def.label,
      value: site ? permissionValueFor(perms, site, def.id) : def.defaultValue,
      defaultValue: def.defaultValue,
      options: SITE_PERMISSION_VALUES,
    })),
  };
}
