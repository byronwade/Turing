import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { readdir, readFile, stat, writeFile } from "node:fs/promises";
import { dirname, extname, isAbsolute, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { validateDesktopPackageSnapshot } from "./src/desktop-release-model.js";
import { validateProductionReleaseSnapshot } from "./src/desktop-production-model.js";
import { validateMacosSigningEvidence } from "./src/macos-signing-model.js";
import { validateWindowsSigningEvidence } from "./src/windows-signing-model.js";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "../..");
const args = new Map(process.argv.slice(2).map((arg) => {
  const [key, ...rest] = arg.split("=");
  return [key.replace(/^--/, ""), rest.join("=") || "true"];
}));

const platform = String(args.get("platform") || "windows").toLowerCase();
const profile = String(args.get("profile") || "release").toLowerCase();
const packageDir = resolve(root, args.get("package-dir") || `dist-desktop/${platform}/${profile}`);
const updateManifestPath = resolve(root, args.get("update-manifest") || "dist-desktop/update-manifest.json");
const runtimeSmokePath = resolve(root, args.get("runtime-smoke") || `dist-desktop/${platform}-${profile}-runtime-smoke.json`);
const signingEvidencePath = resolve(root, args.get("signing-evidence") || `dist-desktop/${platform}-${profile}-signing.json`);
const output = resolve(root, args.get("output") || `dist-desktop/${platform}-${profile}-production-readiness.json`);

async function readJson(path) {
  return JSON.parse((await readFile(path, "utf8")).replace(/^\uFEFF/, ""));
}

async function readOptionalJson(path) {
  try {
    return await readJson(path);
  } catch (error) {
    if (error?.code === "ENOENT") return null;
    throw error;
  }
}

async function pathExists(path) {
  try {
    await stat(path);
    return true;
  } catch (error) {
    if (error?.code === "ENOENT") return false;
    throw error;
  }
}

async function listFiles(dir, prefix = "") {
  if (!await pathExists(dir)) return [];
  const entries = await readdir(dir, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    const abs = join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...await listFiles(abs, rel));
    } else if (entry.isFile()) {
      const info = await stat(abs);
      files.push({ rel: rel.replaceAll("\\", "/"), abs, size: info.size });
    }
  }
  return files.sort((a, b) => a.rel.localeCompare(b.rel));
}

function resolveArtifactPath(value, fallback) {
  const text = String(value || "");
  if (!text) return fallback;
  if (isAbsolute(text)) return text;
  const normalized = text.replaceAll("\\", "/");
  if (normalized.startsWith("dist-desktop/")) return resolve(root, text);
  return resolve(packageDir, text);
}

function sha256(bytes) {
  return createHash("sha256").update(bytes).digest("hex").toUpperCase();
}

async function fileSha256(path) {
  return sha256(await readFile(path));
}

function detectInstaller(files) {
  const candidates = files.filter((file) => {
    const ext = extname(file.rel).toLowerCase();
    if (platform === "windows") return [".msix", ".msi"].includes(ext) || /setup|installer/i.test(file.rel) && ext === ".exe";
    if (platform === "macos") return [".dmg", ".pkg"].includes(ext);
    return false;
  });
  const installer = candidates[0];
  if (!installer) {
    return {
      kind: "missing",
      sha256: null,
      size_bytes: 0,
      path: null,
    };
  }
  const ext = extname(installer.rel).toLowerCase();
  const kind = platform === "windows"
    ? ext === ".msix" ? "msix" : "installer-exe"
    : ext === ".pkg" ? "pkg" : "dmg";
  return {
    kind,
    path: relative(root, installer.abs).replaceAll("\\", "/"),
    size_bytes: installer.size,
  };
}

function windowsSignature(binaryPath) {
  if (platform !== "windows") return {};
  const command = [
    "& { param($target)",
    "$sig = Get-AuthenticodeSignature -LiteralPath $target;",
    "$cert = $sig.SignerCertificate;",
    "[pscustomobject]@{",
    "Status = [string]$sig.Status;",
    "Subject = if ($cert) { [string]$cert.Subject } else { '' };",
    "Thumbprint = if ($cert) { [string]$cert.Thumbprint } else { '' }",
    "} | ConvertTo-Json -Compress",
    "}",
  ].join(" ");
  const result = spawnSync("powershell", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", command, binaryPath], {
    cwd: root,
    encoding: "utf8",
    windowsHide: true,
  });
  if (result.status !== 0) {
    return {
      signed: false,
      verification_status: "unavailable",
      certificate_thumbprint: "",
      publisher: "",
      timestamp_url: "",
      error: (result.stderr || result.stdout || "").trim().slice(-500),
    };
  }
  try {
    const data = JSON.parse(result.stdout.trim());
    const valid = data.Status === "Valid";
    return {
      signed: valid,
      verification_status: valid ? "valid" : String(data.Status || "missing").toLowerCase(),
      certificate_thumbprint: String(data.Thumbprint || ""),
      publisher: String(data.Subject || ""),
      timestamp_url: "",
    };
  } catch (error) {
    return {
      signed: false,
      verification_status: "unreadable",
      certificate_thumbprint: "",
      publisher: "",
      timestamp_url: "",
      error: String(error?.message || error),
    };
  }
}

function mergeWindowsSigningEvidence(signature, evidence, installer) {
  const validation = validateWindowsSigningEvidence(evidence || {}, installer || {});
  if (!validation.valid) {
    return {
      ...signature,
      signing_evidence_valid: false,
      signing_evidence_issues: validation.issues,
    };
  }
  return {
    ...signature,
    signed: signature.signed === true && evidence.signed === true,
    verification_status: signature.verification_status === "valid" && evidence.verification_status === "valid" ? "valid" : signature.verification_status,
    certificate_thumbprint: signature.certificate_thumbprint || evidence.certificate_thumbprint,
    publisher: signature.publisher || evidence.publisher,
    timestamp_url: evidence.timestamp_url,
    signing_evidence_valid: true,
    signing_evidence_source: relative(root, signingEvidencePath).replaceAll("\\", "/"),
  };
}

function mergeMacosSigningEvidence(evidence, installer) {
  const validation = validateMacosSigningEvidence(evidence || {}, installer || {});
  if (!validation.valid) {
    return {
      signed: false,
      hardened_runtime: false,
      notarized: false,
      stapled: false,
      gatekeeper_status: "missing",
      team_id: "",
      signing_evidence_valid: false,
      signing_evidence_issues: validation.issues,
    };
  }
  return {
    signed: evidence.signed === true,
    hardened_runtime: evidence.hardened_runtime === true,
    notarized: evidence.notarized === true,
    stapled: evidence.stapled === true,
    gatekeeper_status: evidence.gatekeeper_status,
    team_id: evidence.team_id,
    signing_identity: evidence.signing_identity,
    bundle_id: evidence.bundle_id,
    signing_evidence_valid: true,
    signing_evidence_source: relative(root, signingEvidencePath).replaceAll("\\", "/"),
  };
}

function runtimeSmokeFromProof(proof) {
  if (!proof || typeof proof !== "object") return null;
  const cleanup = proof.processCleanup?.ownedLeaks || proof.processCleanup?.leaked || null;
  const navigation = proof.navigation || {};
  const realPagePainted = Boolean(
    proof.paint
      && proof.paint.distinctContentColors >= 6
      && proof.paint.contentContrast >= 36
      && proof.paint.contentDarkShare <= 0.995
      && proof.paint.contentLightShare <= 0.995,
  );
  const styledEarlyPaint = Boolean(
    proof.earlyPaint
      && proof.earlyPaint.distinctContentColors >= 4
      && proof.earlyPaint.contentContrast >= 12
      && proof.earlyPaint.contentDarkShare <= 0.98
      && proof.earlyPaint.contentLightShare <= 0.995,
  );
  const navigationOk = Boolean(
    navigation.backResult === true
      && navigation.forwardResult === true
      && navigation.reloadResult === true
      && navigation.hardReloadResult === true,
  );
  const opened = proof.kind === "native-host-load-proof"
    && proof.packagedRelease === true
    && String(proof.platform || "").toLowerCase() === platform
    && String(proof.profile || "").toLowerCase() === profile
    && Boolean(proof.shellProcessId)
    && Boolean(proof.contentProcessId)
    && proof.attachObserved === true;
  return {
    platform,
    profile,
    opened,
    styled_early_paint: styledEarlyPaint,
    early_paint: proof.earlyPaint || null,
    real_page_painted: realPagePainted,
    navigation_ok: navigationOk,
    excess_processes: Number.isFinite(Number(cleanup?.total)) ? Number(cleanup.total) : null,
    shell_ready_ms: proof.firstPaintMetrics?.shellReadyMs ?? null,
    browser_attach_ms: proof.firstPaintMetrics?.bootSurfaceAttachMs ?? null,
    source: relative(root, runtimeSmokePath).replaceAll("\\", "/"),
  };
}

function runtimeSmokeFromReport(testResults = {}) {
  const row = (testResults.results || []).find((item) => item.id === "native-host-paint");
  const passed = row?.status === "passed";
  return {
    platform,
    profile,
    opened: false,
    styled_early_paint: false,
    early_paint: null,
    real_page_painted: false,
    navigation_ok: false,
    excess_processes: null,
    shell_ready_ms: null,
    browser_attach_ms: null,
    source: passed ? "native-host-paint exists, but not a packaged release smoke run" : "missing packaged release smoke run",
  };
}

const manifestPath = join(packageDir, "build-manifest.json");
const manifest = await readOptionalJson(manifestPath) || {
  schema_version: 1,
  platform,
  profile,
  strategy: "missing",
  binary: "",
  shell_assets: "",
};
const shellDir = resolveArtifactPath(manifest.shell_assets, join(packageDir, "shell"));
const binaryPath = resolveArtifactPath(manifest.binary, join(packageDir, platform === "windows" ? "turing-nova.exe" : "turing-nova"));
const shellFiles = await listFiles(shellDir);
const packageFiles = await listFiles(packageDir);
const packageFileKeys = packageFiles.flatMap((file) => [
  file.abs,
  file.rel,
  relative(root, file.abs).replaceAll("\\", "/"),
]);
const packageFileSizes = Object.fromEntries(packageFiles.flatMap((file) => [
  [file.abs, file.size],
  [file.rel, file.size],
  [relative(root, file.abs).replaceAll("\\", "/"), file.size],
]));
const buildMetadata = await readOptionalJson(join(shellDir, "build-metadata.json")) || {};
const testResults = await readOptionalJson(join(shellDir, "test-results.json")) || {};
const updateManifest = await readOptionalJson(updateManifestPath) || {};
const runtimeSmokeProof = await readOptionalJson(runtimeSmokePath);
const signingEvidence = await readOptionalJson(signingEvidencePath);
const packageReport = validateDesktopPackageSnapshot({
  manifest,
  packageFiles: packageFileKeys,
  packageFileSizes,
  shellFiles: shellFiles.map((file) => file.rel),
  shellFileSizes: Object.fromEntries(shellFiles.map((file) => [file.rel, file.size])),
  buildMetadata,
  testResults,
}, { expectedSourceSha256: buildMetadata.source_sha256 });
const installer = detectInstaller(packageFiles);
if (installer.path) installer.sha256 = await fileSha256(resolve(root, installer.path));
const signingTargetPath = installer.path ? resolve(root, installer.path) : binaryPath;
const signing = platform === "windows"
  ? mergeWindowsSigningEvidence(windowsSignature(signingTargetPath), signingEvidence, installer)
  : mergeMacosSigningEvidence(signingEvidence, installer);

const snapshot = {
  platform,
  profile,
  generated_at: new Date().toISOString(),
  packageReport,
  updateManifest: {
    valid: updateManifest.validation?.valid === true,
    packageCount: Number(updateManifest.validation?.packageCount || updateManifest.packages?.length || 0),
    channel: updateManifest.channel,
    sourceSha256: updateManifest.source_sha256,
  },
  installer,
  signing,
  runtimeSmoke: runtimeSmokeFromProof(runtimeSmokeProof) || runtimeSmokeFromReport(testResults),
};

const production = validateProductionReleaseSnapshot(snapshot);
const report = {
  schema_version: 1,
  production_ready: production.productionReady,
  production,
  snapshot,
};

await writeFile(output, `${JSON.stringify(report, null, 2)}\n`);
console.log(JSON.stringify({
  output,
  productionReady: production.productionReady,
  issueCount: production.issueCount,
  issues: production.issues,
}, null, 2));
