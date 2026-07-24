export const DEFAULT_SETTINGS_FLAGS = Object.freeze({
  adblock: true,
  https: true,
  dnt: true,
  block3p: true,
  fingerprint: true,
  safeBrowse: true,
  memSaver: true,
  energy: false,
  preload: true,
  hwaccel: true,
  prefetch: true,
  quic: true,
  autofill: true,
  passwords: true,
  sync: true,
  sugg: true,
  devmode: false,
  fade: true,
  autozen: true,
  clearCookies: false,
  bookmarksBar: false,
  askDownload: false,
  restoreSession: true,
  unlockFill: true,
  paymentMethods: true,
  preferPasskeys: true,
  noHttpFill: true,
  filterEasyList: true,
  filterEasyPrivacy: true,
  filterPeterLowe: true,
  filterBadware: true,
  filterAnnoyances: false,
  filterRegional: false,
  a11yType: true,
  a11yCalm: true,
  readOrder: false,
});

export const SETTINGS_FLAG_KEYS = new Set(Object.keys(DEFAULT_SETTINGS_FLAGS));

export function createSettingsFlags(overrides = {}) {
  const flags = { ...DEFAULT_SETTINGS_FLAGS };
  for (const [key, value] of Object.entries(overrides || {})) {
    if (SETTINGS_FLAG_KEYS.has(key)) flags[key] = Boolean(value);
  }
  return flags;
}

export function toggleSettingsFlag(flags, key, value = null) {
  const normalized = createSettingsFlags(flags);
  if (!SETTINGS_FLAG_KEYS.has(key)) {
    return {
      flags: normalized,
      changed: false,
      key,
      value: normalized[key],
      reason: "unknown-setting",
    };
  }
  const nextValue = typeof value === "boolean" ? value : !normalized[key];
  if (normalized[key] === nextValue) {
    return {
      flags: normalized,
      changed: false,
      key,
      value: nextValue,
      reason: "unchanged",
    };
  }
  return {
    flags: { ...normalized, [key]: nextValue },
    changed: true,
    key,
    value: nextValue,
    reason: "updated",
  };
}

export function filterSettingsNavigation(groups = [], query = "") {
  const needle = String(query || "").trim().toLowerCase();
  return groups
    .map((group) => {
      const items = (group.items || []).filter((item) => {
        const label = String(item[1] || "");
        return !needle || label.toLowerCase().includes(needle);
      });
      return { ...group, items };
    })
    .filter((group) => group.items.length > 0);
}

export function buildSettingsRuntimeSummary(flags = {}, shellData = null, runtime = null) {
  const normalized = createSettingsFlags(flags);
  const reportSummary = shellData?.developer?.test_results?.summary || null;
  return {
    developerEnabled: normalized.devmode,
    liveDataStatus: runtime?.dataReloadStatus || "pending",
    dataUpdated: shellData?.updated || "loading",
    latestTestText: reportSummary
      ? `${Number(reportSummary.passed || 0)}/${Number(reportSummary.total || 0)} passed`
      : "none",
    securityDefaultsEnabled: [
      normalized.adblock,
      normalized.https,
      normalized.dnt,
      normalized.block3p,
      normalized.fingerprint,
      normalized.safeBrowse,
    ].every(Boolean),
    performanceDefaultsEnabled: [
      normalized.memSaver,
      normalized.preload,
      normalized.hwaccel,
      normalized.prefetch,
      normalized.quic,
    ].every(Boolean),
  };
}
