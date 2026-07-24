export const REQUIRED_SHELL_FILES = Object.freeze([
  "index.html",
  "nova-shell.js",
  "nova-full.js",
  "build-metadata.json",
  "shell-data.json",
  "test-results.json",
]);

export const RELEASE_PLATFORMS = Object.freeze(["windows", "macos"]);
export const RELEASE_PROFILES = Object.freeze(["debug", "release"]);

function normalizeSet(values = []) {
  return new Set((Array.isArray(values) ? values : []).map((value) => String(value || "").replaceAll("\\", "/")));
}

function hasFile(files, path) {
  const normalized = String(path || "").replaceAll("\\", "/");
  return files.has(normalized);
}

function fileSize(fileSizes = {}, path) {
  const normalized = String(path || "").replaceAll("\\", "/");
  return Number(fileSizes[normalized] ?? fileSizes[path] ?? 0);
}

function shellFileCandidates(manifest = {}, path) {
  const file = String(path || "").replaceAll("\\", "/");
  const shell = String(manifest.shell_assets || "").replaceAll("\\", "/").replace(/\/$/, "");
  return shell ? [file, `${shell}/${file}`] : [file];
}

function hasShellFile(files, manifest, path) {
  return shellFileCandidates(manifest, path).some((candidate) => hasFile(files, candidate));
}

function shellFileSize(fileSizes, manifest, path) {
  for (const candidate of shellFileCandidates(manifest, path)) {
    const size = fileSize(fileSizes, candidate);
    if (size > 0) return size;
  }
  return 0;
}

function requiredShellState(files, fileSizes, manifest, path) {
  const candidates = shellFileCandidates(manifest, path);
  for (const candidate of candidates) {
    if (hasFile(files, candidate)) {
      return { present: true, size: fileSize(fileSizes, candidate) };
    }
  }
  return { present: false, size: 0 };
}

function validSha(value) {
  return /^[A-Fa-f0-9]{64}$/.test(String(value || ""));
}

export function launchCommandForPackage(manifest = {}) {
  const binary = String(manifest.binary || "");
  const shell = String(manifest.shell_assets || "");
  if (!binary || !shell) return [];
  return [binary, "--no-build", `--shell-dir=${shell}`];
}

export function validateDesktopPackageSnapshot(snapshot = {}, options = {}) {
  const manifest = snapshot.manifest && typeof snapshot.manifest === "object" ? snapshot.manifest : {};
  const packageFiles = normalizeSet(snapshot.packageFiles);
  const shellFiles = normalizeSet(snapshot.shellFiles);
  const shellFileSizes = snapshot.shellFileSizes || {};
  const expectedSourceSha256 = String(options.expectedSourceSha256 || "").toUpperCase();
  const metadata = snapshot.buildMetadata && typeof snapshot.buildMetadata === "object" ? snapshot.buildMetadata : {};
  const testResults = snapshot.testResults && typeof snapshot.testResults === "object" ? snapshot.testResults : {};
  const issues = [];

  if (manifest.schema_version !== 1) issues.push("manifest schema_version must be 1");
  if (!RELEASE_PLATFORMS.includes(manifest.platform)) issues.push("manifest platform must be windows or macos");
  if (!RELEASE_PROFILES.includes(manifest.profile)) issues.push("manifest profile must be debug or release");
  if (!manifest.strategy) issues.push("manifest strategy is required");
  if (!manifest.binary) issues.push("manifest binary is required");
  if (!manifest.shell_assets) issues.push("manifest shell_assets is required");
  if (manifest.binary && !hasFile(packageFiles, manifest.binary)) issues.push("packaged binary is missing");
  if (manifest.binary && fileSize(snapshot.packageFileSizes, manifest.binary) <= 0) issues.push("packaged binary is empty");

  const requiredShellStates = REQUIRED_SHELL_FILES.map((file) => [file, requiredShellState(shellFiles, shellFileSizes, manifest, file)]);
  for (const [file, state] of requiredShellStates) {
    if (!state.present) issues.push(`shell asset missing: ${file}`);
    if (state.present && state.size <= 0) issues.push(`shell asset is empty: ${file}`);
  }

  if (!validSha(metadata.source_sha256)) issues.push("build metadata source_sha256 is missing");
  if (expectedSourceSha256 && metadata.source_sha256 !== expectedSourceSha256) {
    issues.push("packaged shell source_sha256 is stale");
  }
  if (metadata.design_tokens?.source_sha256 && metadata.design_tokens.source_sha256 !== metadata.source_sha256) {
    issues.push("design token source hash does not match packaged shell source");
  }

  const freshness = testResults.source_freshness || {};
  const summary = testResults.summary || {};
  if (Number(summary.total) > 0 && Number(freshness.current) !== Number(summary.total)) {
    issues.push("packaged test report is not fully current-source");
  }
  if (Number(summary.failed) > 0 || Number(summary.skipped) > 0) {
    issues.push("packaged test report contains failed or skipped rows");
  }

  const launchCommand = launchCommandForPackage(manifest);
  if (launchCommand.length === 0) issues.push("packaged launch command cannot be created");

  return {
    schemaVersion: 1,
    platform: manifest.platform || null,
    profile: manifest.profile || null,
    strategy: manifest.strategy || null,
    sourceSha256: metadata.source_sha256 || null,
    expectedSourceSha256: expectedSourceSha256 || null,
    requiredShellFiles: REQUIRED_SHELL_FILES.length,
    shellFilesPresent: requiredShellStates.filter(([, state]) => state.present).length,
    launchCommand,
    installReady: issues.length === 0,
    issues,
  };
}
