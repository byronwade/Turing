import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  buildMacosCodeSignArgs,
  buildMacosNotarySubmitArgs,
  normalizeMacosSigningOptions,
  validateMacosSigningEvidence,
} from "./src/macos-signing-model.js";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "../..");
const args = new Map(process.argv.slice(2).map((arg) => {
  const [key, ...rest] = arg.split("=");
  return [key.replace(/^--/, ""), rest.join("=") || "true"];
}));

const profile = String(args.get("profile") || "release").toLowerCase();
const appPath = resolve(root, args.get("app") || `dist-desktop/macos/${profile}/Nova Browser.app`);
const dmgPath = resolve(root, args.get("dmg") || `dist-desktop/macos/${profile}/nova-browser-0.1.0.dmg`);
const output = resolve(root, args.get("output") || `dist-desktop/macos-${profile}-signing.json`);
const identity = args.get("identity") || process.env.MACOS_CODESIGN_IDENTITY;
const teamId = args.get("team-id") || process.env.MACOS_TEAM_ID;
const bundleId = args.get("bundle-id") || process.env.MACOS_BUNDLE_ID;
const entitlementsPath = args.get("entitlements") || process.env.MACOS_CODESIGN_ENTITLEMENTS;
const notaryKeychainProfile = args.get("notary-profile") || process.env.MACOS_NOTARY_KEYCHAIN_PROFILE;
const appleId = args.get("apple-id") || process.env.MACOS_NOTARY_APPLE_ID;
const passwordEnv = args.get("password-env") || "MACOS_NOTARY_PASSWORD";
const preflight = args.has("preflight") || args.has("dry-run");

function commandExists(command) {
  const probe = spawnSync("/usr/bin/env", ["which", command], {
    encoding: "utf8",
    windowsHide: true,
  });
  return probe.status === 0;
}

function run(command, commandArgs, label) {
  const result = spawnSync(command, commandArgs, {
    cwd: root,
    encoding: "utf8",
    windowsHide: true,
  });
  if (result.status !== 0) {
    throw new Error(`${label} failed with ${result.status}\n${result.stdout}\n${result.stderr}`);
  }
  return `${result.stdout}\n${result.stderr}`.trim();
}

async function sha256(path) {
  return createHash("sha256").update(await readFile(path)).digest("hex").toUpperCase();
}

function assessGatekeeper(path, type) {
  const args = type === "open"
    ? ["--assess", "--type", "open", "--context", "context:primary-signature", "--verbose=4", path]
    : ["--assess", "--type", type, "--verbose=4", path];
  const result = spawnSync("spctl", args, {
    cwd: root,
    encoding: "utf8",
    windowsHide: true,
  });
  return {
    accepted: result.status === 0,
    status: result.status === 0 ? "accepted" : "rejected",
    output: `${result.stdout}\n${result.stderr}`.trim().slice(-1200),
  };
}

const normalized = normalizeMacosSigningOptions({
  appPath,
  dmgPath,
  identity,
  teamId,
  bundleId,
  entitlementsPath,
  notaryKeychainProfile,
  appleId,
  passwordEnv,
}, process.env);
const codeSign = buildMacosCodeSignArgs({
  appPath,
  dmgPath,
  identity,
  teamId,
  bundleId,
  entitlementsPath,
  notaryKeychainProfile,
  appleId,
  passwordEnv,
  env: process.env,
});
const notary = buildMacosNotarySubmitArgs({
  appPath,
  dmgPath,
  identity,
  teamId,
  bundleId,
  entitlementsPath,
  notaryKeychainProfile,
  appleId,
  passwordEnv,
  env: process.env,
});
const platformIssues = [];
if (process.platform !== "darwin") platformIssues.push("macOS signing and notarization require a macOS runner");
for (const command of ["codesign", "hdiutil", "xcrun", "spctl"]) {
  if (process.platform === "darwin" && !commandExists(command)) platformIssues.push(`${command} is required`);
}
if (!existsSync(appPath)) platformIssues.push(`macOS app bundle is missing: ${appPath}`);

if (preflight || !normalized.ready || !codeSign.ready || !notary.ready || platformIssues.length > 0) {
  const issues = [...new Set([
    ...normalized.issues,
    ...codeSign.issues,
    ...notary.issues,
    ...platformIssues,
  ])];
  const report = {
    schema_version: 1,
    platform: "macos",
    profile,
    app: appPath,
    dmg: dmgPath,
    ready: issues.length === 0,
    issues,
    signing_mode: identity ? "developer-id-application" : "missing",
    notarization_mode: notaryKeychainProfile ? "keychain-profile" : appleId ? "apple-id" : "missing",
    team_id: teamId || "",
    bundle_id: normalized.bundleId,
  };
  console.log(JSON.stringify(report, null, 2));
  if (!preflight && issues.length > 0) process.exit(1);
  process.exit(0);
}

await mkdir(dirname(dmgPath), { recursive: true });
await mkdir(dirname(output), { recursive: true });
run("codesign", codeSign.args, "codesign");
run("codesign", ["--verify", "--deep", "--strict", "--verbose=2", appPath], "codesign verify");
run("hdiutil", ["create", "-volname", "Nova Browser", "-srcfolder", appPath, "-ov", "-format", "UDZO", dmgPath], "hdiutil create");
const artifactSha256BeforeNotary = await sha256(dmgPath);
const notaryOutput = run("xcrun", notary.args, "notarytool submit");
run("xcrun", ["stapler", "staple", appPath], "staple app");
run("xcrun", ["stapler", "staple", dmgPath], "staple dmg");
const appGatekeeper = assessGatekeeper(appPath, "execute");
const dmgGatekeeper = assessGatekeeper(dmgPath, "open");
const artifactSha256 = await sha256(dmgPath);
const evidence = {
  schema_version: 1,
  platform: "macos",
  profile,
  artifact_path: dmgPath,
  artifact_sha256: artifactSha256,
  artifact_sha256_before_notary: artifactSha256BeforeNotary,
  app_path: appPath,
  signed: true,
  hardened_runtime: true,
  notarized: true,
  stapled: true,
  gatekeeper_status: appGatekeeper.accepted && dmgGatekeeper.accepted ? "accepted" : "rejected",
  team_id: normalized.teamId,
  signing_identity: normalized.identity,
  bundle_id: normalized.bundleId,
  notarytool_tail: notaryOutput.slice(-1200),
  app_gatekeeper_tail: appGatekeeper.output,
  dmg_gatekeeper_tail: dmgGatekeeper.output,
};
const validation = validateMacosSigningEvidence(evidence, { sha256: artifactSha256 });
evidence.validation = validation;
await writeFile(output, `${JSON.stringify(evidence, null, 2)}\n`);
console.log(JSON.stringify({
  output,
  artifact: dmgPath,
  signed: evidence.signed,
  notarized: evidence.notarized,
  stapled: evidence.stapled,
  gatekeeper_status: evidence.gatekeeper_status,
  valid: validation.valid,
  issues: validation.issues,
}, null, 2));
if (!validation.valid || evidence.gatekeeper_status !== "accepted") process.exit(1);
