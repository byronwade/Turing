export const ADBLOCK_CATEGORIES = Object.freeze({
  ads: "Advertising",
  analytics: "Analytics",
  tracker: "Tracker",
  social: "Social widget",
  annoyance: "Page annoyance",
});

export const DEFAULT_ADBLOCK_RULES = Object.freeze({
  domainSuffixes: Object.freeze([
    Object.freeze(["doubleclick.net", "ads"]),
    Object.freeze(["googlesyndication.com", "ads"]),
    Object.freeze(["googleadservices.com", "ads"]),
    Object.freeze(["adservice.google.com", "ads"]),
    Object.freeze(["adnxs.com", "ads"]),
    Object.freeze(["criteo.com", "ads"]),
    Object.freeze(["taboola.com", "ads"]),
    Object.freeze(["outbrain.com", "ads"]),
    Object.freeze(["scorecardresearch.com", "tracker"]),
    Object.freeze(["hotjar.com", "tracker"]),
    Object.freeze(["fullstory.com", "tracker"]),
    Object.freeze(["segment.io", "analytics"]),
    Object.freeze(["amplitude.com", "analytics"]),
    Object.freeze(["google-analytics.com", "analytics"]),
    Object.freeze(["analytics.google.com", "analytics"]),
    Object.freeze(["googletagmanager.com", "analytics"]),
    Object.freeze(["facebook.net", "social"]),
    Object.freeze(["connect.facebook.net", "social"]),
  ]),
  hostPrefixes: Object.freeze([
    Object.freeze(["ad.", "ads"]),
    Object.freeze(["ads.", "ads"]),
    Object.freeze(["adserver.", "ads"]),
    Object.freeze(["analytics.", "analytics"]),
    Object.freeze(["metrics.", "analytics"]),
    Object.freeze(["tracker.", "tracker"]),
    Object.freeze(["tracking.", "tracker"]),
  ]),
  pathContains: Object.freeze([
    Object.freeze(["/pagead/", "ads"]),
    Object.freeze(["/ads/", "ads"]),
    Object.freeze(["/adserver/", "ads"]),
    Object.freeze(["/banner", "ads"]),
    Object.freeze(["/prebid", "ads"]),
    Object.freeze(["/collect", "analytics"]),
    Object.freeze(["/analytics", "analytics"]),
    Object.freeze(["/gtm.js", "analytics"]),
    Object.freeze(["/analytics.js", "analytics"]),
    Object.freeze(["/fbevents.js", "social"]),
    Object.freeze(["/tracking", "tracker"]),
    Object.freeze(["/tracker", "tracker"]),
    Object.freeze(["/pixel", "tracker"]),
  ]),
  strictPathContains: Object.freeze([
    Object.freeze(["/intercom", "annoyance"]),
    Object.freeze(["/chat-widget", "annoyance"]),
    Object.freeze(["/newsletter-popup", "annoyance"]),
    Object.freeze(["/cookie-banner", "annoyance"]),
  ]),
  cosmeticSelectors: Object.freeze([
    "[id^='ad-']",
    "[class*=' ad-']",
    "[class*='banner-ad']",
    "[class*='sponsored']",
    "[data-ad-slot]",
    "iframe[src*='doubleclick']",
  ]),
});

const MAX_CLASSIFY_URL_LENGTH = 2048;
const MAX_FILTERED_REQUESTS = 100000;
const STRICT_CATEGORIES = new Set(["ads", "analytics", "tracker", "social", "annoyance"]);
const STANDARD_CATEGORIES = new Set(["ads", "analytics", "tracker"]);

// DELIBERATE EXCEPTION to "one parser" (url-model.js): this runs once per
// network request — 25k of them inside an 80ms budget — and constructing a URL
// per call does not fit. It is a tokenizer, not a second opinion: its host
// rules (lowercase, strip userinfo, strip port, strip trailing dot) must stay
// identical to parseNovaUrl's, and test-adblock-model asserts they agree.
function parseHttpParts(input) {
  const raw = String(input || "").trim().slice(0, MAX_CLASSIFY_URL_LENGTH);
  if (!raw) return null;
  const scheme = raw.match(/^([a-z][a-z0-9+.-]*):\/\//i);
  if (scheme && !/^https?$/i.test(scheme[1])) return null;
  const rest = scheme ? raw.slice(scheme[0].length) : raw;
  const hostPart = rest.split(/[/?#]/, 1)[0];
  if (!hostPart || /\s/.test(hostPart)) return null;
  // Strip userinfo ("user:pass@host") before reading the host, otherwise
  // "https://a@doubleclick.net/" would parse as a non-http URL and skip the
  // filter entirely. A trailing dot is dropped too so "doubleclick.net." and
  // "doubleclick.net" are the same host to the rules below.
  const authority = hostPart.slice(hostPart.lastIndexOf("@") + 1);
  const host = authority.replace(/:\d+$/, "").replace(/\.+$/, "").toLowerCase();
  if (!host || !host.includes(".")) return null;
  return {
    hostname: host,
    pathnameSearch: rest.slice(hostPart.length).toLowerCase() || "/",
  };
}

function parseUrl(input) {
  const raw = String(input || "").trim().slice(0, MAX_CLASSIFY_URL_LENGTH);
  if (!raw) return null;
  try {
    return new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `https://${raw}`);
  } catch {
    return null;
  }
}

function sameOrSubdomain(hostname, suffix) {
  return hostname === suffix || hostname.endsWith(`.${suffix}`);
}

// Cheap reject test, compiled from the rules themselves. Every rule family
// matches by substring/suffix/prefix, so a regex of the same needles is a
// strict superset: a miss here cannot be a match below. Deriving it (rather
// than hand-maintaining a keyword list) is what keeps it honest — an earlier
// hardcoded version silently disabled rules it forgot to mention, and knew
// nothing about caller-supplied rules.
const prefilterCache = new WeakMap();

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function compilePrefilter(rules) {
  const cached = prefilterCache.get(rules);
  if (cached) return cached;
  const needles = (list) => (list || []).map(([needle]) => escapeRegExp(needle)).filter(Boolean);
  const hostNeedles = [...needles(rules.domainSuffixes), ...needles(rules.hostPrefixes)];
  const pathNeedles = [...needles(rules.pathContains), ...needles(rules.strictPathContains)];
  const compiled = {
    host: hostNeedles.length ? new RegExp(hostNeedles.join("|")) : null,
    path: pathNeedles.length ? new RegExp(pathNeedles.join("|")) : null,
  };
  prefilterCache.set(rules, compiled);
  return compiled;
}

function mightMatchAdblockRule(host, path, rules, pathRules) {
  let prefilter;
  try {
    prefilter = compilePrefilter(rules);
  } catch {
    return true; // Unusable rules object: fall through to the precise loops.
  }
  if (prefilter.host && prefilter.host.test(host)) return true;
  return Boolean(pathRules && prefilter.path && prefilter.path.test(path));
}

function firstPartyHost(firstPartyOrigin) {
  const fast = parseHttpParts(firstPartyOrigin);
  if (fast) return fast.hostname;
  const parsed = parseUrl(firstPartyOrigin);
  if (parsed) return parsed.hostname.toLowerCase();
  return String(firstPartyOrigin || "").trim().replace(/^https?:\/\//i, "").split(/[/?#]/, 1)[0].toLowerCase();
}

export function normalizeAdblockLevel(level = "standard") {
  const normalized = String(level || "").toLowerCase();
  return normalized === "off" || normalized === "strict" ? normalized : "standard";
}

export function classifyAdblockRequest(url, {
  firstPartyOrigin = null,
  rules = DEFAULT_ADBLOCK_RULES,
  pathRules = true,
} = {}) {
  const parsed = parseHttpParts(url);
  if (!parsed) {
    return { matched: false, category: null, reason: "not-http", host: null };
  }
  const host = parsed.hostname;
  const path = parsed.pathnameSearch;
  const firstParty = firstPartyHost(firstPartyOrigin);

  if (!mightMatchAdblockRule(host, path, rules, pathRules)) {
    return { matched: false, category: null, reason: "no-match", host, firstParty: host === firstParty };
  }

  for (const [suffix, category] of rules.domainSuffixes || []) {
    if (sameOrSubdomain(host, suffix)) return { matched: true, category, reason: `domain:${suffix}`, host, firstParty: host === firstParty };
  }
  for (const [prefix, category] of rules.hostPrefixes || []) {
    if (host.startsWith(prefix)) return { matched: true, category, reason: `host:${prefix}`, host, firstParty: host === firstParty };
  }
  if (pathRules) {
    for (const [needle, category] of rules.pathContains || []) {
      if (path.includes(needle)) return { matched: true, category, reason: `path:${needle}`, host, firstParty: host === firstParty };
    }
    for (const [needle, category] of rules.strictPathContains || []) {
      if (path.includes(needle)) return { matched: true, category, reason: `strict-path:${needle}`, host, firstParty: host === firstParty };
    }
  }
  return { matched: false, category: null, reason: "no-match", host, firstParty: host === firstParty };
}

export function resolveAdblockDecision(url, {
  enabled = true,
  firstPartyOrigin = null,
  resourceType = "subresource",
  siteLevel = "standard",
  rules = DEFAULT_ADBLOCK_RULES,
} = {}) {
  const level = normalizeAdblockLevel(siteLevel);
  // Path rules ("/pixel", "/collect", "/banner") describe subresources. A
  // top-level page whose own URL happens to contain one — en.wikipedia.org's
  // "/wiki/Pixel", github.com's "/collections/..." — is not a tracker, so match
  // documents on host rules only.
  const classification = classifyAdblockRequest(url, {
    firstPartyOrigin,
    rules,
    pathRules: resourceType !== "document",
  });
  if (!enabled) return { action: "allow", level, ...classification, reason: "global-disabled" };
  if (level === "off") return { action: "allow", level, ...classification, reason: "site-shield-off" };
  if (!classification.matched) return { action: "allow", level, ...classification };

  const blockedCategories = level === "strict" ? STRICT_CATEGORIES : STANDARD_CATEGORIES;
  if (!blockedCategories.has(classification.category)) {
    return { action: "allow", level, ...classification, reason: "category-allowed" };
  }
  return {
    action: "block",
    level,
    resourceType,
    ...classification,
    reason: classification.reason,
  };
}

export function filterAdblockRequests(requests = [], options = {}) {
  const limit = Math.min(MAX_FILTERED_REQUESTS, Math.max(0, requests.length));
  const allowed = [];
  const blocked = [];
  const categories = {};
  const level = normalizeAdblockLevel(options.siteLevel);
  const enabled = options.enabled !== false;
  const blockedCategories = level === "strict" ? STRICT_CATEGORIES : STANDARD_CATEGORIES;
  if (!enabled || level === "off") {
    for (let index = 0; index < limit; index += 1) allowed.push(requests[index]);
    return {
      allowed,
      blocked,
      summary: {
        scanned: limit,
        truncated: requests.length > limit,
        allowed: allowed.length,
        blocked: 0,
        categories,
      },
    };
  }
  for (let index = 0; index < limit; index += 1) {
    const request = requests[index];
    const url = typeof request === "string" ? request : request?.url;
    const classification = classifyAdblockRequest(url, options);
    if (classification.matched && blockedCategories.has(classification.category)) {
      blocked.push({ index, url, category: classification.category, reason: classification.reason });
      categories[classification.category] = (categories[classification.category] || 0) + 1;
    } else {
      allowed.push(request);
    }
  }
  return {
    allowed,
    blocked,
    summary: {
      scanned: limit,
      truncated: requests.length > limit,
      allowed: allowed.length,
      blocked: blocked.length,
      categories,
    },
  };
}

export function cosmeticSelectorsForAdblock({ enabled = true, siteLevel = "standard", rules = DEFAULT_ADBLOCK_RULES, maxSelectors = 64 } = {}) {
  if (!enabled || normalizeAdblockLevel(siteLevel) === "off") return [];
  return (rules.cosmeticSelectors || []).slice(0, Math.max(0, Math.min(64, Number(maxSelectors) || 0)));
}
