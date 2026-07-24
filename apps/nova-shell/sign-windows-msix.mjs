import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  buildWindowsSignToolArgs,
  normalizeWindowsSigningOptions,
  validateWindowsSigningEvidence,
} from "./src/windows-signing-model.js";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "../..");
const args = new Map(process.argv.slice(2).map((arg) => {
  const [key, ...rest] = arg.split("=");
  return [key.replace(/^--/, ""), rest.join("=") || "true"];
}));

const profile = String(args.get("profile") || "release").toLowerCase();
const input = resolve(root, args.get("input") || `dist-desktop/windows/${profile}/nova-browser-0.1.0.0.msix`);
const output = resolve(root, args.get("output") || `dist-desktop/windows-${profile}-signing.json`);
const timestampUrl = args.get("timestamp-url") || process.env.WINDOWS_SIGN_TIMESTAMP_URL;
const certPath = args.get("cert-path") || process.env.WINDOWS_SIGN_CERT_PATH;
const thumbprint = args.get("thumbprint") || process.env.WINDOWS_SIGN_CERT_THUMBPRINT;
const certPasswordEnv = args.get("cert-password-env") || "WINDOWS_SIGN_CERT_PASSWORD";
const preflight = args.has("preflight") || args.has("dry-run");

function findSignTool() {
  const candidates = [
    process.env.SIGNTOOL,
    "C:/Program Files (x86)/Windows Kits/10/bin/10.0.26100.0/x64/signtool.exe",
    "C:/Program Files (x86)/Windows Kits/10/bin/10.0.19041.0/x64/signtool.exe",
  ].filter(Boolean);
  return candidates.find((candidate) => existsSync(candidate)) || "signtool.exe";
}

async function sha256(path) {
  return createHash("sha256").update(await readFile(path)).digest("hex").toUpperCase();
}

function powershellSignature(path) {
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
  const result = spawnSync("powershell", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", command, path], {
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
      error: (result.stderr || result.stdout || "").trim().slice(-800),
    };
  }
  const data = JSON.parse(result.stdout.trim());
  const valid = data.Status === "Valid";
  return {
    signed: valid,
    verification_status: valid ? "valid" : String(data.Status || "missing").toLowerCase(),
    certificate_thumbprint: String(data.Thumbprint || ""),
    publisher: String(data.Subject || ""),
  };
}

if (!existsSync(input)) {
  throw new Error(`MSIX artifact is missing: ${input}`);
}

const env = process.env;
const normalized = normalizeWindowsSigningOptions({
  timestampUrl,
  certPath,
  thumbprint,
  certPasswordEnv,
}, env);
const signTool = findSignTool();
const signCommand = buildWindowsSignToolArgs({
  input,
  timestampUrl,
  certPath,
  thumbprint,
  certPasswordEnv,
  env,
});

if (preflight || !normalized.ready || !signCommand.ready) {
  const issues = [...new Set([...normalized.issues, ...signCommand.issues])];
  const report = {
    schema_version: 1,
    platform: "windows",
    profile,
    input,
    signTool,
    ready: normalized.ready && signCommand.ready,
    issues,
    timestamp_url: normalized.timestampUrl,
    signing_mode: normalized.certPath ? "pfx" : normalized.thumbprint ? "certificate-store" : "missing",
  };
  console.log(JSON.stringify(report, null, 2));
  if (!preflight && report.issues.length > 0) process.exit(1);
  process.exit(0);
}

const beforeSha256 = await sha256(input);
const signed = spawnSync(signTool, signCommand.args, {
  cwd: root,
  encoding: "utf8",
  windowsHide: true,
});
if (signed.status !== 0) {
  throw new Error(`signtool sign failed with ${signed.status}\n${signed.stdout}\n${signed.stderr}`);
}

const verify = spawnSync(signTool, ["verify", "/pa", "/v", input], {
  cwd: root,
  encoding: "utf8",
  windowsHide: true,
});
const signature = powershellSignature(input);
const artifactSha256 = await sha256(input);
const evidence = {
  schema_version: 1,
  platform: "windows",
  profile,
  artifact_path: input,
  artifact_sha256: artifactSha256,
  artifact_sha256_before_signing: beforeSha256,
  signed: signature.signed,
  verification_status: signature.verification_status,
  certificate_thumbprint: signature.certificate_thumbprint,
  publisher: signature.publisher,
  timestamp_url: signCommand.timestampUrl,
  signtool: signTool,
  signtool_verify_exit_code: verify.status,
  signtool_verify_tail: `${verify.stdout}\n${verify.stderr}`.trim().slice(-1200),
};
const validation = validateWindowsSigningEvidence(evidence, { sha256: artifactSha256 });
evidence.validation = validation;
await writeFile(output, `${JSON.stringify(evidence, null, 2)}\n`);
console.log(JSON.stringify({
  output,
  signed: evidence.signed,
  verification_status: evidence.verification_status,
  certificate_thumbprint: evidence.certificate_thumbprint,
  publisher: evidence.publisher,
  timestamp_url: evidence.timestamp_url,
  valid: validation.valid,
  issues: validation.issues,
}, null, 2));
if (!validation.valid || verify.status !== 0) process.exit(1);
