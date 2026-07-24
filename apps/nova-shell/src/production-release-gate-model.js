import { normalizeMacosSigningOptions } from "./macos-signing-model.js";
import { normalizeWindowsSigningOptions } from "./windows-signing-model.js";

export const RELEASE_GATE_PLATFORMS = Object.freeze(["windows", "macos"]);

function text(value) {
  return String(value || "").trim();
}

function snapshotReport(snapshot = {}) {
  const production = snapshot.production && typeof snapshot.production === "object"
    ? snapshot.production
    : snapshot;
  return {
    platform: text(production.platform || snapshot.platform).toLowerCase(),
    productionReady: production.productionReady === true || snapshot.production_ready === true,
    issueCount: Number(production.issueCount ?? snapshot.issueCount ?? 0),
    issues: Array.isArray(production.issues) ? production.issues : Array.isArray(snapshot.issues) ? snapshot.issues : [],
  };
}

function redactedCredentialState(platform, normalized = {}, extra = {}) {
  return {
    platform,
    ready: normalized.ready === true,
    issues: Array.isArray(normalized.issues) ? normalized.issues : [],
    ...extra,
  };
}

export function normalizeProductionCredentialState(env = {}, options = {}) {
  const windows = normalizeWindowsSigningOptions({
    timestampUrl: options.windowsTimestampUrl,
    certPath: options.windowsCertPath,
    thumbprint: options.windowsThumbprint,
    certPasswordEnv: options.windowsCertPasswordEnv,
  }, env);
  const macos = normalizeMacosSigningOptions({
    appPath: options.macosAppPath || "dist-desktop/macos/release/Nova Browser.app",
    dmgPath: options.macosDmgPath || "dist-desktop/macos/release/nova-browser-0.1.0.dmg",
    identity: options.macosIdentity,
    teamId: options.macosTeamId,
    bundleId: options.macosBundleId,
    notaryKeychainProfile: options.macosNotaryKeychainProfile,
    appleId: options.macosAppleId,
    passwordEnv: options.macosPasswordEnv,
  }, env);
  return {
    schemaVersion: 1,
    windows: redactedCredentialState("windows", windows, {
      signing_mode: windows.certPath ? "pfx" : windows.thumbprint ? "certificate-store" : "missing",
      timestamp_configured: Boolean(windows.timestampUrl),
      certificate_configured: Boolean(windows.certPath || windows.thumbprint),
    }),
    macos: redactedCredentialState("macos", macos, {
      signing_mode: macos.identity ? "developer-id-application" : "missing",
      notarization_mode: macos.notaryKeychainProfile ? "keychain-profile" : macos.appleId ? "apple-id" : "missing",
      team_configured: Boolean(macos.teamId),
      bundle_id: macos.bundleId,
    }),
  };
}

function catalogState(testResults = {}) {
  const summary = testResults.summary || {};
  const freshness = testResults.source_freshness || {};
  const total = Number(summary.total || 0);
  const passed = Number(summary.passed || 0);
  const failed = Number(summary.failed || 0);
  const skipped = Number(summary.skipped || 0);
  const current = Number(freshness.current || 0);
  const ready = total > 0 && passed === total && failed === 0 && skipped === 0 && current === total;
  return {
    ready,
    total,
    passed,
    failed,
    skipped,
    current,
  };
}

function action(id, platform, label, detail) {
  return { id, platform, label, detail };
}

function actionForCredentialIssue(platform, issue) {
  if (platform === "windows") {
    if (issue.includes("certificate path or thumbprint")) {
      return action(
        "windows-signing-certificate",
        "windows",
        "Configure Windows signing certificate",
        "Set WINDOWS_SIGN_CERT_PATH with WINDOWS_SIGN_CERT_PASSWORD, or set WINDOWS_SIGN_CERT_THUMBPRINT for certificate-store signing.",
      );
    }
    if (issue.includes("timestamp URL")) {
      return action("windows-timestamp", "windows", "Configure Windows timestamp URL", "Set WINDOWS_SIGN_TIMESTAMP_URL to an HTTPS timestamp authority.");
    }
  }
  if (platform === "macos") {
    if (issue.includes("Developer ID Application")) {
      return action("macos-developer-id", "macos", "Configure macOS Developer ID identity", "Set MACOS_CODESIGN_IDENTITY on the macOS release runner.");
    }
    if (issue.includes("macOS team id")) {
      return action("macos-team-id", "macos", "Configure macOS team id", "Set MACOS_TEAM_ID for signing and notarization evidence.");
    }
    if (issue.includes("notarytool")) {
      return action(
        "macos-notary-credentials",
        "macos",
        "Configure macOS notarization credentials",
        "Set MACOS_NOTARY_KEYCHAIN_PROFILE, or set MACOS_NOTARY_APPLE_ID with MACOS_NOTARY_PASSWORD.",
      );
    }
  }
  return action(`${platform}-credential-${issue.slice(0, 32).replace(/[^a-z0-9]+/gi, "-").toLowerCase()}`, platform, "Resolve release credential issue", issue);
}

function actionForSnapshotIssue(platform, issue) {
  if (platform === "windows") {
    if (issue.includes("certificate thumbprint") || issue.includes("artifact must be signed") || issue.includes("signature verification")) {
      return action(
        "windows-signing-certificate",
        "windows",
        "Configure Windows signing certificate",
        "Sign the Windows installer with a trusted certificate and write valid signing evidence for the current artifact.",
      );
    }
    if (issue.includes("publisher")) {
      return action("windows-publisher-identity", "windows", "Configure Windows publisher identity", "Write signing evidence with the trusted publisher subject for Nova Browser.");
    }
    if (issue.includes("timestamp URL")) {
      return action("windows-timestamp", "windows", "Configure Windows timestamp URL", "Timestamp the Windows signature with an HTTPS timestamp authority and include it in signing evidence.");
    }
  }
  if (platform === "macos") {
    if (issue.includes("desktop package") || issue.includes("packaged") || issue.includes("source hash")) {
      return action("macos-production-snapshot", "macos", "Produce macOS production snapshot", "Run the macOS release workflow and upload the packaged Nova Browser app, shell assets, update manifest, signing evidence, and readiness JSON.");
    }
    if (issue.includes("installer kind") || issue.includes("installer sha256") || issue.includes("installer size")) {
      return action("macos-dmg-artifact", "macos", "Produce signed macOS DMG", "Create the Nova Browser DMG on the macOS runner after Developer ID signing and notarization.");
    }
    if (issue.includes("Developer ID") || issue.includes("hardened runtime") || issue.includes("notarization") || issue.includes("Gatekeeper")) {
      return action("macos-developer-id", "macos", "Configure macOS Developer ID signing", "Sign the app with Developer ID, hardened runtime, notarize it, staple tickets, and record accepted Gatekeeper evidence.");
    }
    if (issue.includes("team id")) {
      return action("macos-team-id", "macos", "Configure macOS team id", "Set MACOS_TEAM_ID for signing and production readiness evidence.");
    }
  }
  if (issue.includes("styled early paint") || issue.includes("early paint metrics")) {
    return action(`${platform}-early-paint-proof`, platform, `Prove ${platform} styled first paint`, `Run the ${platform} packaged runtime smoke with early-paint metrics and no blank black or unstyled content flash.`);
  }
  if (issue.includes("runtime smoke")) {
    return action(`${platform}-runtime-smoke`, platform, `Run ${platform} packaged runtime smoke`, `Launch the packaged ${platform} app and record startup, navigation, paint, and cleanup evidence.`);
  }
  return null;
}

function dedupeActions(actions) {
  const seen = new Set();
  return actions.filter((item) => {
    if (seen.has(item.id)) return false;
    seen.add(item.id);
    return true;
  });
}

export function validateProductionReleaseGate(input = {}) {
  const snapshots = Array.isArray(input.snapshots) ? input.snapshots.map(snapshotReport) : [];
  const snapshotByPlatform = new Map(snapshots.map((snapshot) => [snapshot.platform, snapshot]));
  const credentials = input.credentials || normalizeProductionCredentialState(input.env || {});
  const catalog = catalogState(input.testResults || {});
  const issues = [];
  const ownerActions = [];

  for (const platform of RELEASE_GATE_PLATFORMS) {
    const snapshot = snapshotByPlatform.get(platform);
    if (!snapshot) {
      issues.push(`${platform} production snapshot is required`);
      ownerActions.push(action(`${platform}-production-snapshot`, platform, `Produce ${platform} production snapshot`, `Run the ${platform} release package, update manifest, signing, and runtime-smoke gates.`));
    } else if (!snapshot.productionReady) {
      issues.push(`${platform} production snapshot is not ready`);
      for (const item of snapshot.issues) {
        issues.push(`${platform}: ${item}`);
        const ownerAction = actionForSnapshotIssue(platform, item);
        if (ownerAction) ownerActions.push(ownerAction);
      }
    }

    const credential = credentials[platform] || {};
    if (credential.ready !== true) {
      issues.push(`${platform} release credentials are not ready`);
      for (const item of credential.issues || []) {
        ownerActions.push(actionForCredentialIssue(platform, item));
      }
    }
  }

  if (catalog.ready !== true) {
    issues.push("developer test catalog must be fully passing and current-source");
    ownerActions.push(action("test-catalog-current", "all", "Refresh current test catalog", "Run the full catalog with current source before release."));
  }

  const macosWorkflowReady = input.macosWorkflowReady === true;
  if (!macosWorkflowReady) {
    issues.push("macOS release workflow must be available on a macOS runner");
    ownerActions.push(action("macos-release-runner", "macos", "Run macOS release workflow", "Publish and run desktop-host-build.yml on a macOS runner with signing/notary secrets configured."));
  }

  return {
    schemaVersion: 1,
    productionReady: issues.length === 0,
    issueCount: issues.length,
    issues,
    ownerActions: dedupeActions(ownerActions),
    catalog,
    platforms: RELEASE_GATE_PLATFORMS.map((platform) => ({
      platform,
      snapshotReady: snapshotByPlatform.get(platform)?.productionReady === true,
      credentialReady: credentials[platform]?.ready === true,
    })),
  };
}
