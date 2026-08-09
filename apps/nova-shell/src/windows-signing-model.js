export const DEFAULT_WINDOWS_TIMESTAMP_URL = "https://timestamp.digicert.com";

function text(value) {
  return String(value || "").trim();
}

function validHttpsUrl(value) {
  try {
    return new URL(text(value)).protocol === "https:";
  } catch {
    return false;
  }
}

function validSha(value) {
  return /^[A-Fa-f0-9]{64}$/.test(text(value));
}

function validThumbprint(value) {
  return /^[A-Fa-f0-9]{40,64}$/.test(text(value));
}

export function normalizeWindowsSigningOptions(input = {}, env = {}) {
  const timestampUrl = text(input.timestampUrl || env.WINDOWS_SIGN_TIMESTAMP_URL || DEFAULT_WINDOWS_TIMESTAMP_URL);
  const certPath = text(input.certPath || env.WINDOWS_SIGN_CERT_PATH);
  const thumbprint = text(input.thumbprint || env.WINDOWS_SIGN_CERT_THUMBPRINT);
  const certPasswordEnv = text(input.certPasswordEnv || "WINDOWS_SIGN_CERT_PASSWORD");
  const store = text(input.store || env.WINDOWS_SIGN_CERT_STORE || "My");
  const fileDigest = text(input.fileDigest || "SHA256").toUpperCase();
  const timestampDigest = text(input.timestampDigest || "SHA256").toUpperCase();
  const issues = [];

  if (!validHttpsUrl(timestampUrl)) issues.push("timestamp URL must be https");
  if (!certPath && !validThumbprint(thumbprint)) issues.push("certificate path or thumbprint is required");
  if (certPath && text(input.certPassword || env.WINDOWS_SIGN_CERT_PASSWORD_CLI)) {
    issues.push("certificate password must come from an environment variable, not command arguments");
  }
  if (certPath && !text(env[certPasswordEnv])) issues.push(`${certPasswordEnv} is required for pfx signing`);
  if (!["SHA256", "SHA384", "SHA512"].includes(fileDigest)) issues.push("file digest must be SHA256, SHA384, or SHA512");
  if (!["SHA256", "SHA384", "SHA512"].includes(timestampDigest)) issues.push("timestamp digest must be SHA256, SHA384, or SHA512");

  return {
    timestampUrl,
    certPath,
    thumbprint,
    certPasswordEnv,
    store,
    fileDigest,
    timestampDigest,
    ready: issues.length === 0,
    issues,
  };
}

export function buildWindowsSignToolArgs(options = {}) {
  const normalized = normalizeWindowsSigningOptions(options, options.env || {});
  if (!normalized.ready) return { ready: false, issues: normalized.issues, args: [] };
  const input = text(options.input);
  if (!input) return { ready: false, issues: ["input artifact is required"], args: [] };

  const args = [
    "sign",
    "/fd", normalized.fileDigest,
    "/td", normalized.timestampDigest,
    "/tr", normalized.timestampUrl,
  ];
  if (normalized.certPath) {
    args.push("/f", normalized.certPath, "/p", text((options.env || {})[normalized.certPasswordEnv]));
  } else {
    args.push("/sha1", normalized.thumbprint, "/s", normalized.store);
  }
  args.push(input);
  return { ready: true, issues: [], args, timestampUrl: normalized.timestampUrl };
}

export function validateWindowsSigningEvidence(evidence = {}, artifact = {}) {
  const issues = [];
  if (evidence.platform !== "windows") issues.push("signing evidence platform must be windows");
  if (evidence.profile !== "release") issues.push("signing evidence profile must be release");
  if (evidence.signed !== true) issues.push("signing evidence must be signed");
  if (evidence.verification_status !== "valid") issues.push("signing evidence verification must be valid");
  if (!validThumbprint(evidence.certificate_thumbprint)) issues.push("signing evidence certificate thumbprint is required");
  if (!text(evidence.publisher)) issues.push("signing evidence publisher is required");
  if (!validHttpsUrl(evidence.timestamp_url)) issues.push("signing evidence timestamp URL must be https");
  if (!validSha(evidence.artifact_sha256)) issues.push("signing evidence artifact sha256 is required");
  if (validSha(artifact.sha256) && validSha(evidence.artifact_sha256)
    && artifact.sha256.toUpperCase() !== evidence.artifact_sha256.toUpperCase()) {
    issues.push("signing evidence artifact sha256 must match current installer");
  }
  return {
    valid: issues.length === 0,
    issues,
  };
}
