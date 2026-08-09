export const DEFAULT_EXTENSIONS = Object.freeze([
  Object.freeze({ id: "nova-shield", icon: "shield", name: "Nova Shield", by: "Nova Labs", description: "Blocks ads, trackers, and fingerprinting across every site. Built in - always on.", enabled: true, permissions: "All sites", builtIn: true, version: "4.2.1", sizeMb: 2.1 }),
  Object.freeze({ id: "vault-password-manager", icon: "key", name: "Vault Password Manager", by: "vault.io", description: "Autofill logins and generate strong passwords, secured with end-to-end encryption.", enabled: true, permissions: "All sites", version: "1.18.0", sizeMb: 8.4 }),
  Object.freeze({ id: "colorpeek", icon: "palette", name: "ColorPeek", by: "Studio Eleven", description: "Eyedropper and palette extractor for any page. Grab hex, HSL, and Tailwind tokens.", enabled: true, permissions: "On click", version: "0.9.3", sizeMb: 0.6 }),
  Object.freeze({ id: "reader-mode-plus", icon: "eye", name: "Reader Mode+", by: "Quiet Software", description: "Strips clutter for a clean, typographic reading view with adjustable width.", enabled: false, permissions: "On click", version: "2.0.0", sizeMb: 1.2 }),
  Object.freeze({ id: "raindrop", icon: "bookmark", name: "Raindrop", by: "Raindrop.io", description: "Save pages, articles, and links to collections that sync across your devices.", enabled: true, permissions: "All sites", version: "6.4.12", sizeMb: 5.7 }),
  Object.freeze({ id: "react-devtools", icon: "blocks", name: "React DevTools", by: "Meta", description: "Inspect component trees, props, and hooks for React apps you build.", enabled: true, permissions: "localhost", version: "5.3.1", sizeMb: 3.3 }),
  Object.freeze({ id: "quietwrite-pro", icon: "type", name: "Comprehensive Writing Suite - Grammar, Style & Tone for Email, Docs, and Long-Form Publishing (Professional Edition)", by: "quietwrite.software", description: "Real-time grammar, clarity, and tone suggestions across every site you write on. Understands context, matches your voice, and keeps everything on device - even store descriptions this long clamp cleanly after three lines.", enabled: false, permissions: "All sites - Clipboard - Downloads - Notifications", version: "1.0.0-beta.7", sizeMb: 48.9 }),
]);

function sameId(left, right) {
  return String(left) === String(right);
}

function safeText(value, fallback = "") {
  const text = String(value ?? "").trim();
  return text || fallback;
}

export function buildExtensionsView(extensions = DEFAULT_EXTENSIONS, { query = "" } = {}) {
  const q = safeText(query).toLowerCase();
  const rows = q
    ? extensions.filter((extension) => [
      extension.name,
      extension.by,
      extension.description,
      extension.permissions,
    ].some((value) => safeText(value).toLowerCase().includes(q)))
    : extensions;
  const enabled = rows.filter((extension) => extension.enabled).length;
  const totalSizeMb = rows.reduce((sum, extension) => sum + (Number(extension.sizeMb) || 0), 0);
  return {
    rows,
    summary: {
      total: extensions.length,
      shown: rows.length,
      enabled,
      disabled: rows.length - enabled,
      builtIn: rows.filter((extension) => extension.builtIn).length,
      totalSizeMb: Number(totalSizeMb.toFixed(1)),
    },
    headline: `${enabled} of ${rows.length} enabled`,
  };
}

export function toggleExtensionState(extensions = [], id) {
  let changed = false;
  const next = extensions.map((extension) => {
    if (!sameId(extension.id, id)) return extension;
    changed = true;
    return { ...extension, enabled: !extension.enabled };
  });
  return { extensions: changed ? next : extensions, changed };
}

export function removeExtensionState(extensions = [], id) {
  const target = extensions.find((extension) => sameId(extension.id, id));
  if (!target || target.builtIn) return { extensions, changed: false, reason: target?.builtIn ? "built-in" : "missing" };
  return {
    extensions: extensions.filter((extension) => !sameId(extension.id, id)),
    changed: true,
    reason: "removed",
  };
}

export function createExtensionState(extensions = [], input = {}) {
  const id = safeText(input.id, `extension-${Date.now()}`);
  const extension = {
    id,
    icon: safeText(input.icon, "blocks"),
    name: safeText(input.name, "New extension"),
    by: safeText(input.by, "Local developer"),
    description: safeText(input.description, "Installed locally."),
    enabled: Boolean(input.enabled),
    permissions: safeText(input.permissions, "On click"),
    builtIn: Boolean(input.builtIn),
    version: safeText(input.version, "0.1.0"),
    sizeMb: Math.max(0, Number.isFinite(Number(input.sizeMb)) ? Number(input.sizeMb) : 0),
  };
  const withoutDuplicate = extensions.filter((item) => !sameId(item.id, extension.id));
  return { extensions: [extension, ...withoutDuplicate], extension };
}

export function buildExtensionToggleCommand(extension = {}, nextEnabled = !extension.enabled) {
  return {
    commandType: "extension.toggle",
    payload: {
      id: extension.id ?? null,
      name: safeText(extension.name),
      enabled: Boolean(nextEnabled),
      built_in: Boolean(extension.builtIn),
      permissions: safeText(extension.permissions),
    },
  };
}

export function buildExtensionRemoveCommand(extension = {}) {
  return {
    commandType: "extension.remove",
    payload: {
      id: extension.id ?? null,
      name: safeText(extension.name),
      built_in: Boolean(extension.builtIn),
    },
  };
}

export function buildExtensionInstallCommand(extension = {}) {
  return {
    commandType: "extension.install",
    payload: {
      id: extension.id ?? null,
      name: safeText(extension.name),
      source: safeText(extension.source, "local"),
      enabled: Boolean(extension.enabled),
      permissions: safeText(extension.permissions),
    },
  };
}

export function buildExtensionStoreCommand(query = "") {
  return {
    commandType: "extension.store.open",
    payload: {
      query: safeText(query),
    },
  };
}
