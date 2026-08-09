// One place that understands what a URL is.
//
// Before this existed the shell carried URLs as scheme-stripped strings and
// every consumer re-derived what it needed, usually with `url.split("/")[0]`.
// Six partial parsers disagreed about ports, userinfo, case, trailing dots and
// internal schemes, and that disagreement was not cosmetic: the shield popup
// read a different key than the shield writer (so it reported "Standard" while
// protection was off), "clear site data" looked under a key that never existed,
// the padlock was derived after the scheme had already been stripped, and the
// address bar rendered `apple.com@evil.example` with `apple.com` emphasized.
//
// Parse once, carry the result. A consumer reads a field instead of inventing
// its own rule, so the security indicator, the shield key, the permission key
// and the zoom key cannot drift apart — they are the same value.

export const INTERNAL_URL_SCHEMES = Object.freeze(["nova:", "about:", "file:", "data:", "blob:", "javascript:", "vbscript:"]);

const SCHEME_RE = /^([a-z][a-z0-9+.-]*):\/\//i;
const BARE_SCHEME_RE = /^([a-z][a-z0-9+.-]*):/i;
const MAX_URL_LENGTH = 2048;
// A hostname and nothing else: no scheme, path, query, port, or userinfo.
const BARE_HOST_RE = /^[a-z0-9][a-z0-9.-]*$/i;

const EMPTY = Object.freeze({
  raw: "",
  valid: false,
  internal: true,
  scheme: "",
  host: "",
  port: "",
  origin: "",
  path: "",
  href: "",
  display: "",
  isSecure: true,
});

/// A hostname is only usable as an identity key if it looks like one. Anything
/// else (an object stringified to "[object Object]", "javascript:alert(1)",
/// a bare "https:") must not become a permission or shield bucket.
function usableHost(value) {
  const host = String(value || "").toLowerCase();
  if (!host || host.length > 253) return "";
  if (!/^[a-z0-9._-]+$/.test(host)) return "";
  if (host.startsWith(".") || host.startsWith("-")) return "";
  return host.replace(/\.+$/, "");
}

function schemeOf(raw) {
  const withSlashes = raw.match(SCHEME_RE);
  if (withSlashes) return `${withSlashes[1].toLowerCase()}:`;
  // A bare "name:" prefix is only a scheme when we recognise it. Treating any
  // such prefix as a scheme would read "github.com:8443/x" as the scheme
  // "github.com:" and lose the host entirely.
  const bare = raw.match(BARE_SCHEME_RE);
  if (!bare) return "";
  const candidate = `${bare[1].toLowerCase()}:`;
  return INTERNAL_URL_SCHEMES.includes(candidate) ? candidate : "";
}

/**
 * Parse any address the shell handles into a frozen value object.
 *
 * `host` is the bare hostname: lowercased, no userinfo, no port, no trailing
 * dot — the identity key for permissions, shield levels, zoom and the vault.
 * `display` is what a human should be shown; it never contains userinfo, which
 * is what makes `https://apple.com@evil.example/` render honestly.
 */
export function parseNovaUrl(input) {
  const source = input && typeof input === "object" && !Array.isArray(input) ? input.url : input;
  const raw = String(source ?? "").trim().slice(0, MAX_URL_LENGTH);
  if (!raw) return EMPTY;

  const scheme = schemeOf(raw);
  const internalScheme = scheme && INTERNAL_URL_SCHEMES.includes(scheme);
  if (internalScheme) {
    return Object.freeze({
      ...EMPTY,
      raw,
      valid: true,
      internal: true,
      scheme,
      // Internal pages have no network identity, so they get no host: they must
      // never share a permission or shield bucket with a real site.
      display: raw,
      href: raw,
      // nova:// and about: are shell-owned surfaces, so they are "secure";
      // an explicit http:// is the only thing this shell calls insecure.
      isSecure: true,
    });
  }

  // Fast path for a bare hostname. tab.url is scheme-stripped, so this is by
  // far the most common shape, and callers parse in bulk — the vault view runs
  // one parse per entry across the whole list. Constructing a URL for these is
  // measurably slower and produces exactly the same result.
  if (!scheme && BARE_HOST_RE.test(raw)) {
    const fastHost = usableHost(raw);
    if (fastHost) {
      return Object.freeze({
        raw,
        valid: true,
        internal: false,
        scheme: "https:",
        host: fastHost,
        port: "",
        origin: `https://${fastHost}`,
        path: "",
        href: `https://${fastHost}/`,
        display: fastHost,
        isSecure: true,
      });
    }
  }

  const href = scheme ? raw : `https://${raw}`;
  let parsed = null;
  try {
    parsed = new URL(href);
  } catch {
    parsed = null;
  }
  if (!parsed) {
    return Object.freeze({ ...EMPTY, raw, valid: false, internal: true, scheme, display: raw.replace(SCHEME_RE, "") });
  }

  const host = usableHost(parsed.hostname);
  const path = `${parsed.pathname === "/" ? "" : parsed.pathname}${parsed.search}${parsed.hash}`;
  return Object.freeze({
    raw,
    valid: Boolean(host),
    internal: false,
    scheme: parsed.protocol,
    host,
    port: parsed.port || "",
    origin: host ? `${parsed.protocol}//${parsed.host}` : "",
    path,
    href: host ? parsed.href : "",
    // Built from the parsed host (plus the port, which is part of what the user
    // asked for), so credentials in the authority can never be mistaken for the
    // domain the way `apple.com@evil.example` was.
    display: host ? `${host}${parsed.port ? `:${parsed.port}` : ""}${path}` : raw.replace(SCHEME_RE, ""),
    // Only an explicit http:// is insecure; scheme-less input is upgraded.
    isSecure: parsed.protocol !== "http:",
  });
}

/** The identity key for a site, or "" when the input has no usable host. */
export function urlHost(input) {
  return parseNovaUrl(input).host;
}

/** What a human should read. Never contains userinfo. */
export function urlDisplay(input) {
  return parseNovaUrl(input).display;
}
