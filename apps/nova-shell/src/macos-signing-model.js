export const DEFAULT_MACOS_BUNDLE_ID = "com.nova.browser";

function text(value) {
  return String(value || "").trim();
}

function validSha(value) {
  return /^[A-Fa-f0-9]{64}$/.test(text(value));
}

function hasNotaryCredentials(input = {}, env = {}) {
  const keychainProfile = text(input.notaryKeychainProfile || env.MACOS_NOTARY_KEYCHAIN_PROFILE);
  const appleId = text(input.appleId || env.MACOS_NOTARY_APPLE_ID);
  const passwordEnv = text(input.passwordEnv || "MACOS_NOTARY_PASSWORD");
  const password = text(env[passwordEnv]);
  const teamId = text(input.teamId || env.MACOS_TEAM_ID);
  return Boolean(keychainProfile || (appleId && password && teamId));
}

export function normalizeMacosSigningOptions(input = {}, env = {}) {
  const identity = text(input.identity || env.MACOS_CODESIGN_IDENTITY);
  const teamId = text(input.teamId || env.MACOS_TEAM_ID);
  const bundleId = text(input.bundleId || env.MACOS_BUNDLE_ID || DEFAULT_MACOS_BUNDLE_ID);
  const appPath = text(input.appPath);
  const dmgPath = text(input.dmgPath);
  const entitlementsPath = text(input.entitlementsPath || env.MACOS_CODESIGN_ENTITLEMENTS);
  const notaryKeychainProfile = text(input.notaryKeychainProfile || env.MACOS_NOTARY_KEYCHAIN_PROFILE);
  const appleId = text(input.appleId || env.MACOS_NOTARY_APPLE_ID);
  const passwordEnv = text(input.passwordEnv || "MACOS_NOTARY_PASSWORD");
  const hardenedRuntime = input.hardenedRuntime !== false;
  const issues = [];

  if (!appPath) issues.push("macOS app path is required");
  if (!dmgPath) issues.push("macOS dmg path is required");
  if (!identity) issues.push("Developer ID Application signing identity is required");
  if (!teamId) issues.push("macOS team id is required");
  if (!bundleId) issues.push("macOS bundle id is required");
  if (!hardenedRuntime) issues.push("macOS hardened runtime must be enabled");
  if (!hasNotaryCredentials(input, env)) {
    issues.push("notarytool keychain profile or Apple ID credentials are required");
  }
  if (appleId && text(input.password || env.MACOS_NOTARY_PASSWORD_CLI)) {
    issues.push("notary password must come from an environment variable, not command arguments");
  }

  return {
    identity,
    teamId,
    bundleId,
    appPath,
    dmgPath,
    entitlementsPath,
    notaryKeychainProfile,
    appleId,
    passwordEnv,
    hardenedRuntime,
    ready: issues.length === 0,
    issues,
  };
}

export function buildMacosCodeSignArgs(options = {}) {
  const normalized = normalizeMacosSigningOptions(options, options.env || {});
  const issues = normalized.issues.filter((issue) => (
    issue !== "macOS dmg path is required"
      && issue !== "notarytool keychain profile or Apple ID credentials are required"
  ));
  if (issues.length > 0) return { ready: false, issues, args: [] };
  const args = [
    "--force",
    "--deep",
    "--timestamp",
    "--options",
    "runtime",
    "--sign",
    normalized.identity,
  ];
  if (normalized.entitlementsPath) args.push("--entitlements", normalized.entitlementsPath);
  args.push(normalized.appPath);
  return { ready: true, issues: [], args };
}

export function buildMacosNotarySubmitArgs(options = {}) {
  const normalized = normalizeMacosSigningOptions(options, options.env || {});
  if (!normalized.ready) return { ready: false, issues: normalized.issues, args: [] };
  const args = ["notarytool", "submit", normalized.dmgPath, "--wait"];
  if (normalized.notaryKeychainProfile) {
    args.push("--keychain-profile", normalized.notaryKeychainProfile);
  } else {
    // "@env:NAME" makes notarytool read the secret itself. Passing the value
    // put the notary password in the process command line, where any other
    // process on the machine (and process-creation telemetry) can read it —
    // which defeats the check above that rejects it as a CLI argument.
    args.push(
      "--apple-id",
      normalized.appleId,
      "--password",
      `@env:${normalized.passwordEnv}`,
      "--team-id",
      normalized.teamId,
    );
  }
  return { ready: true, issues: [], args };
}

export function validateMacosSigningEvidence(evidence = {}, artifact = {}) {
  const issues = [];
  if (evidence.platform !== "macos") issues.push("signing evidence platform must be macos");
  if (evidence.profile !== "release") issues.push("signing evidence profile must be release");
  if (evidence.signed !== true) issues.push("macOS signing evidence must be signed");
  if (evidence.hardened_runtime !== true) issues.push("macOS signing evidence must use hardened runtime");
  if (evidence.notarized !== true) issues.push("macOS signing evidence must be notarized");
  if (evidence.stapled !== true) issues.push("macOS signing evidence must be stapled");
  if (evidence.gatekeeper_status !== "accepted") issues.push("macOS signing evidence Gatekeeper status must be accepted");
  if (!text(evidence.team_id)) issues.push("macOS signing evidence team id is required");
  if (!text(evidence.signing_identity)) issues.push("macOS signing evidence identity is required");
  if (!text(evidence.bundle_id)) issues.push("macOS signing evidence bundle id is required");
  if (!validSha(evidence.artifact_sha256)) issues.push("macOS signing evidence artifact sha256 is required");
  if (validSha(artifact.sha256) && validSha(evidence.artifact_sha256)
    && artifact.sha256.toUpperCase() !== evidence.artifact_sha256.toUpperCase()) {
    issues.push("macOS signing evidence artifact sha256 must match current installer");
  }
  return {
    valid: issues.length === 0,
    issues,
  };
}
