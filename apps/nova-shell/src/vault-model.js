import { parseNovaUrl } from "./url-model.js";

export const DEFAULT_VAULT_ENTRIES = Object.freeze([
  Object.freeze({ id: 1, site: "linear.app", user: "byron@thorbis.com", pw: "kR7#mve2Qp!Lz9", used: "2 hours ago", totp: true }),
  Object.freeze({ id: 2, site: "github.com", user: "byronwade", pw: "Xy4$np8Wq!vB3d", used: "yesterday", passkey: true }),
  Object.freeze({ id: 3, site: "mercury.com", user: "byron@thorbis.com", pw: "7Hn!qZ4tv#Rm2s", used: "3 days ago", totp: true }),
  Object.freeze({ id: 4, site: "stripe.com", user: "byron@thorbis.com", pw: "Thorbis2024!", used: "6 days ago" }),
  Object.freeze({ id: 5, site: "vercel.com", user: "byron@thorbis.com", pw: "Thorbis2024!", used: "1 week ago" }),
  Object.freeze({ id: 6, site: "figma.com", user: "byron@thorbis.com", pw: "wades123", used: "3 weeks ago" }),
  Object.freeze({ id: 7, site: "notion.com", user: "byron@thorbis.com", pw: "bQ9%zk3Hs!Wd7x", used: "1 month ago" }),
  Object.freeze({ id: 8, site: "intranet.wades.local", user: "bwade", pw: "PlumbCo!2019", used: "2 months ago" }),
]);

export const BREACHED_PASSWORDS = Object.freeze({
  wades123: "LinkedIn, 2021 · 6.5M accounts",
  "PlumbCo!2019": "Dropbox, 2022 · 68M accounts",
});

export const PASSWORD_SCORE_LABELS = Object.freeze(["Very weak", "Weak", "Fair", "Strong", "Excellent"]);

const LOWER = "abcdefghijkmnopqrstuvwxyz";
const UPPER = "ABCDEFGHJKLMNPQRSTUVWXYZ";
const NUMBER = "23456789";
const SYMBOL = "!@#$%^&*?-_=+";

// Same host rule as everything else, so a credential offered for "github.com"
// is decided by the same parse that decides the padlock and the shield.
function normalizeVaultSite(input) {
  return parseNovaUrl(input).host;
}

function secureRandomInt(max, rng) {
  if (!Number.isInteger(max) || max <= 0) throw new Error("max must be a positive integer");
  if (rng) {
    const value = rng(max);
    if (!Number.isInteger(value) || value < 0 || value >= max) throw new Error("rng returned an out-of-range integer");
    return value;
  }
  const cryptoApi = globalThis.crypto;
  if (!cryptoApi || typeof cryptoApi.getRandomValues !== "function") {
    throw new Error("secure password generation requires crypto.getRandomValues");
  }
  const limit = Math.floor(0x100000000 / max) * max;
  const bytes = new Uint32Array(1);
  do {
    cryptoApi.getRandomValues(bytes);
  } while (bytes[0] >= limit);
  return bytes[0] % max;
}

function hasWordNumberSuffixPattern(pw) {
  let index = 0;
  while (index < pw.length) {
    const code = pw.charCodeAt(index);
    const isLetter = (code >= 65 && code <= 90) || (code >= 97 && code <= 122);
    if (!isLetter) break;
    index += 1;
  }
  if (index === 0) return false;
  let digits = 0;
  while (index < pw.length && digits < 5) {
    const code = pw.charCodeAt(index);
    if (code < 48 || code > 57) break;
    index += 1;
    digits += 1;
  }
  if (digits > 4) return false;
  if (index === pw.length) return true;
  if (index === pw.length - 1 && "!@#".includes(pw[index])) return true;
  return false;
}

export function passwordScore(password) {
  const pw = String(password || "");
  if (!pw) return 0;
  let score = 0;
  if (pw.length >= 8) score += 1;
  if (pw.length >= 12) score += 1;
  if (pw.length >= 16) score += 1;
  let lower = false;
  let upper = false;
  let digit = false;
  let symbol = false;
  for (let index = 0; index < pw.length; index += 1) {
    const code = pw.charCodeAt(index);
    if (code >= 97 && code <= 122) lower = true;
    else if (code >= 65 && code <= 90) upper = true;
    else if (code >= 48 && code <= 57) digit = true;
    else symbol = true;
  }
  if (lower && upper) score += 1;
  if (digit) score += 1;
  if (symbol) score += 1;
  if (hasWordNumberSuffixPattern(pw)) score -= 3;
  return Math.max(0, Math.min(4, score - 1));
}

export function buildVaultHealth(entries = [], breached = BREACHED_PASSWORDS) {
  const seen = new Map();
  for (const entry of entries) seen.set(entry.pw, (seen.get(entry.pw) || 0) + 1);
  const reused = [];
  const weak = [];
  const breachedRows = [];
  for (const entry of entries) {
    if (seen.get(entry.pw) > 1) reused.push(entry);
    if (passwordScore(entry.pw) <= 1) weak.push(entry);
    if (breached[entry.pw]) breachedRows.push(entry);
  }
  return { reused, weak, breached: breachedRows };
}

export function filterVaultEntries(entries = [], query = "") {
  const q = String(query || "").trim().toLowerCase();
  if (!q) return entries.slice();
  return entries.filter((entry) => `${entry.site} ${entry.user}`.toLowerCase().includes(q));
}

export function vaultMatchesForDomain(entries = [], domainInput = "") {
  const domain = normalizeVaultSite(domainInput);
  if (!domain) return [];
  return entries.filter((entry) => {
    const site = normalizeVaultSite(entry.site);
    return site && (domain === site || domain.endsWith(`.${site}`));
  });
}

function entryMatchesQuery(entry, q) {
  if (!q) return true;
  const site = String(entry.site || "");
  const user = String(entry.user || "");
  return site.toLowerCase().includes(q) || user.toLowerCase().includes(q);
}

function entryMatchesDomain(entry, domain) {
  if (!domain) return false;
  const site = normalizeVaultSite(entry.site);
  if (!site) return false;
  const offset = domain.length - site.length;
  return offset >= 0 && domain.slice(offset) === site && (offset === 0 || domain.charCodeAt(offset - 1) === 46);
}

export function generatePassword(length = 20, options = {}) {
  const len = Math.max(8, Math.min(64, Number.parseInt(length, 10) || 20));
  const useUpper = options.upper !== false;
  const useNumber = options.number !== false;
  const useSymbol = options.symbol !== false;
  const rng = options.rng;
  const required = [LOWER];
  if (useUpper) required.push(UPPER);
  if (useNumber) required.push(NUMBER);
  if (useSymbol) required.push(SYMBOL);
  const pool = required.join("");
  const chars = [];
  for (const group of required) chars.push(group[secureRandomInt(group.length, rng)]);
  while (chars.length < len) chars.push(pool[secureRandomInt(pool.length, rng)]);
  for (let index = chars.length - 1; index > 0; index -= 1) {
    const swap = secureRandomInt(index + 1, rng);
    [chars[index], chars[swap]] = [chars[swap], chars[index]];
  }
  return chars.join("");
}

export function createVaultEntry(id, overrides = {}) {
  return {
    id,
    site: "new-site.com",
    user: "",
    pw: generatePassword(20),
    used: "just now",
    ...overrides,
  };
}

export function buildVaultView(entries = [], { query = "", domain = "", locked = false } = {}) {
  const q = String(query || "").trim().toLowerCase();
  const normalizedDomain = normalizeVaultSite(domain);
  const isLocked = Boolean(locked);
  const passwordCounts = new Map();
  for (let index = 0; index < entries.length; index += 1) {
    const pw = entries[index].pw;
    passwordCounts.set(pw, (passwordCounts.get(pw) || 0) + 1);
  }
  const shown = [];
  const matches = [];
  const passkeys = [];
  const reused = [];
  const weak = [];
  const breached = [];
  for (let index = 0; index < entries.length; index += 1) {
    const entry = entries[index];
    if (!isLocked && entryMatchesQuery(entry, q)) shown.push(entry);
    if (!isLocked && entryMatchesDomain(entry, normalizedDomain)) matches.push(entry);
    if (entry.passkey) passkeys.push(entry);
    if (passwordCounts.get(entry.pw) > 1) reused.push(entry);
    if (passwordScore(entry.pw) <= 1) weak.push(entry);
    if (BREACHED_PASSWORDS[entry.pw]) breached.push(entry);
  }
  const health = { reused, weak, breached };
  return {
    count: entries.length,
    locked: isLocked,
    shown,
    matches,
    hasDomainMatch: matches.length > 0,
    health,
    passkeys,
    healthCounts: {
      breached: health.breached.length,
      reused: health.reused.length,
      weak: health.weak.length,
    },
  };
}
