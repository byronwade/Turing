export const UPDATE_CHANNELS = Object.freeze(["dev", "beta", "stable"]);
export const UPDATE_APP_ID = "nova-browser";
export const UPDATE_DECISIONS = Object.freeze({
  APPLY: "apply",
  CURRENT: "current",
  DOWNGRADE: "downgrade-blocked",
  INVALID: "invalid",
  PLATFORM_MISMATCH: "platform-mismatch",
});

function normalizeVersion(version = "0.0.0") {
  const text = String(version || "0.0.0").trim();
  const match = text.match(/^(\d+)\.(\d+)\.(\d+)(?:[-+][A-Za-z0-9.-]+)?$/);
  if (!match) return null;
  return match.slice(1, 4).map((part) => Number(part));
}

export function compareVersions(left = "0.0.0", right = "0.0.0") {
  const a = normalizeVersion(left);
  const b = normalizeVersion(right);
  if (!a || !b) return null;
  for (let index = 0; index < 3; index += 1) {
    if (a[index] > b[index]) return 1;
    if (a[index] < b[index]) return -1;
  }
  return 0;
}

function validSha(value) {
  return /^[A-Fa-f0-9]{64}$/.test(String(value || ""));
}

function validPackage(item = {}) {
  return Boolean(
    item
      && typeof item === "object"
      && ["windows", "macos"].includes(item.platform)
      && ["debug", "release"].includes(item.profile)
      && String(item.path || item.url || "").trim()
      && Number(item.size_bytes) > 0
      && validSha(item.package_sha256)
      && validSha(item.source_sha256)
  );
}

export function validateUpdateManifest(manifest = {}) {
  const issues = [];
  if (manifest.schema_version !== 1) issues.push("schema_version must be 1");
  if (manifest.app_id !== UPDATE_APP_ID) issues.push(`app_id must be ${UPDATE_APP_ID}`);
  if (!normalizeVersion(manifest.version)) issues.push("version must be semver");
  if (!UPDATE_CHANNELS.includes(manifest.channel)) issues.push("channel must be dev, beta, or stable");
  if (!validSha(manifest.source_sha256)) issues.push("source_sha256 is required");
  if (!Array.isArray(manifest.packages) || manifest.packages.length === 0) {
    issues.push("at least one package is required");
  } else {
    manifest.packages.forEach((item, index) => {
      if (!validPackage(item)) issues.push(`package ${index} is invalid`);
      if (item.source_sha256 && manifest.source_sha256 && item.source_sha256 !== manifest.source_sha256) {
        issues.push(`package ${index} source_sha256 does not match manifest`);
      }
      if (manifest.channel === "stable" && item.profile !== "release") {
        issues.push(`package ${index} stable channel requires release profile`);
      }
    });
  }
  return {
    schemaVersion: 1,
    valid: issues.length === 0,
    issues,
    packageCount: Array.isArray(manifest.packages) ? manifest.packages.length : 0,
  };
}

export function packageForRuntime(manifest = {}, runtime = {}) {
  const platform = String(runtime.platform || "").toLowerCase();
  const profile = String(runtime.profile || "").toLowerCase();
  return (manifest.packages || []).find((item) => (
    item.platform === platform && item.profile === profile
  )) || null;
}

export function decideUpdate(manifest = {}, runtime = {}) {
  const validation = validateUpdateManifest(manifest);
  if (!validation.valid) {
    return { decision: UPDATE_DECISIONS.INVALID, validation, package: null };
  }
  const target = packageForRuntime(manifest, runtime);
  if (!target) {
    return { decision: UPDATE_DECISIONS.PLATFORM_MISMATCH, validation, package: null };
  }
  if (runtime.channel && runtime.channel !== manifest.channel) {
    return { decision: UPDATE_DECISIONS.PLATFORM_MISMATCH, validation, package: null };
  }
  const comparison = compareVersions(manifest.version, runtime.version || "0.0.0");
  if (comparison == null) {
    return { decision: UPDATE_DECISIONS.INVALID, validation, package: null };
  }
  if (comparison < 0) {
    return { decision: UPDATE_DECISIONS.DOWNGRADE, validation, package: target };
  }
  if (comparison === 0) {
    return { decision: UPDATE_DECISIONS.CURRENT, validation, package: target };
  }
  return { decision: UPDATE_DECISIONS.APPLY, validation, package: target };
}
