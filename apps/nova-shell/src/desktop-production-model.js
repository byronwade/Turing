export const PRODUCTION_PLATFORMS = Object.freeze(["windows", "macos"]);
export const PRODUCTION_PROFILES = Object.freeze(["release"]);
export const INSTALLER_KINDS = Object.freeze({
  WINDOWS: Object.freeze(["msix", "installer-exe"]),
  MACOS: Object.freeze(["dmg", "pkg"]),
});

function validSha(value) {
  return /^[A-Fa-f0-9]{64}$/.test(String(value || ""));
}

function validThumbprint(value) {
  return /^[A-Fa-f0-9]{40,64}$/.test(String(value || ""));
}

function validHttpsUrl(value) {
  try {
    return new URL(String(value || "")).protocol === "https:";
  } catch {
    return false;
  }
}

function validPositiveMs(value, limit) {
  if (value === null || value === undefined || value === "") return false;
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 && number <= limit;
}

function validEarlyStyledPaint(paint = {}) {
  if (!paint || typeof paint !== "object") return false;
  return Number(paint.distinctContentColors) >= 4
    && Number(paint.contentContrast) >= 12
    && Number(paint.contentDarkShare) <= 0.98
    && Number(paint.contentLightShare) <= 0.995;
}

function validateWindowsSigning(evidence = {}, issues) {
  if (!evidence.signed) issues.push("windows artifact must be signed");
  if (evidence.verification_status !== "valid") issues.push("windows signature verification must be valid");
  if (!validThumbprint(evidence.certificate_thumbprint)) issues.push("windows certificate thumbprint is required");
  if (!String(evidence.publisher || "").trim()) issues.push("windows publisher is required");
  if (!validHttpsUrl(evidence.timestamp_url)) issues.push("windows timestamp URL must be https");
}

function validateMacosSigning(evidence = {}, issues) {
  if (!evidence.signed) issues.push("macOS app must be Developer ID signed");
  if (!evidence.hardened_runtime) issues.push("macOS hardened runtime is required");
  if (!evidence.notarized) issues.push("macOS notarization is required");
  if (!evidence.stapled) issues.push("macOS notarization ticket must be stapled");
  if (evidence.gatekeeper_status !== "accepted") issues.push("macOS Gatekeeper status must be accepted");
  if (!String(evidence.team_id || "").trim()) issues.push("macOS team id is required");
}

export function validateProductionReleaseSnapshot(snapshot = {}) {
  const platform = String(snapshot.platform || "").toLowerCase();
  const profile = String(snapshot.profile || "").toLowerCase();
  const packageReport = snapshot.packageReport && typeof snapshot.packageReport === "object" ? snapshot.packageReport : {};
  const updateManifest = snapshot.updateManifest && typeof snapshot.updateManifest === "object" ? snapshot.updateManifest : {};
  const installer = snapshot.installer && typeof snapshot.installer === "object" ? snapshot.installer : {};
  const signing = snapshot.signing && typeof snapshot.signing === "object" ? snapshot.signing : {};
  const runtimeSmoke = snapshot.runtimeSmoke && typeof snapshot.runtimeSmoke === "object" ? snapshot.runtimeSmoke : {};
  const issues = [];

  if (!PRODUCTION_PLATFORMS.includes(platform)) issues.push("platform must be windows or macos");
  if (!PRODUCTION_PROFILES.includes(profile)) issues.push("production profile must be release");
  if (packageReport.installReady !== true) issues.push("desktop package must be installReady");
  if (packageReport.profile && packageReport.profile !== "release") issues.push("desktop package report must be release profile");
  if (!validSha(packageReport.sourceSha256)) issues.push("package source hash is required");

  if (updateManifest.valid !== true) issues.push("update manifest must be valid");
  if (updateManifest.packageCount < 1) issues.push("update manifest must include a package");
  if (updateManifest.channel !== "stable") issues.push("production update channel must be stable");
  if (!validSha(updateManifest.sourceSha256)) issues.push("update manifest source hash is required");
  if (validSha(updateManifest.sourceSha256) && validSha(packageReport.sourceSha256)
    && updateManifest.sourceSha256 !== packageReport.sourceSha256) {
    issues.push("update manifest source hash must match package source hash");
  }

  const allowedInstallers = platform === "windows" ? INSTALLER_KINDS.WINDOWS : platform === "macos" ? INSTALLER_KINDS.MACOS : [];
  if (!allowedInstallers.includes(installer.kind)) issues.push("installer kind is not production-ready for platform");
  if (!validSha(installer.sha256)) issues.push("installer sha256 is required");
  if (Number(installer.size_bytes) <= 0) issues.push("installer size is required");

  if (platform === "windows") validateWindowsSigning(signing, issues);
  if (platform === "macos") validateMacosSigning(signing, issues);

  if (runtimeSmoke.platform !== platform) issues.push("runtime smoke platform must match release platform");
  if (runtimeSmoke.profile !== "release") issues.push("runtime smoke must run release profile");
  if (runtimeSmoke.opened !== true) issues.push("runtime smoke must open the packaged app");
  if (runtimeSmoke.styled_early_paint !== true) issues.push("runtime smoke must prove styled early paint");
  if (!validEarlyStyledPaint(runtimeSmoke.early_paint)) issues.push("runtime smoke early paint metrics must reject blank black or unstyled content");
  if (runtimeSmoke.real_page_painted !== true) issues.push("runtime smoke must paint a real page");
  if (runtimeSmoke.navigation_ok !== true) issues.push("runtime smoke must prove navigation");
  if (runtimeSmoke.excess_processes !== 0) issues.push("runtime smoke must leave no excess browser processes");
  if (!validPositiveMs(runtimeSmoke.shell_ready_ms, 30)) issues.push("runtime shell ready must stay <= 30ms");
  if (!validPositiveMs(runtimeSmoke.browser_attach_ms, 10)) issues.push("runtime browser attach must stay <= 10ms");

  return {
    schemaVersion: 1,
    platform: platform || null,
    profile: profile || null,
    productionReady: issues.length === 0,
    issueCount: issues.length,
    issues,
  };
}

export function summarizeProductionReadiness(snapshots = []) {
  const reports = (Array.isArray(snapshots) ? snapshots : []).map(validateProductionReleaseSnapshot);
  return {
    schemaVersion: 1,
    total: reports.length,
    ready: reports.filter((report) => report.productionReady).length,
    blocked: reports.filter((report) => !report.productionReady).length,
    platforms: reports.map((report) => report.platform).filter(Boolean),
    reports,
  };
}
