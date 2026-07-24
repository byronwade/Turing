import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { copyFile, mkdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { dirname, isAbsolute, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { ensureNovaBrandAssets } from "./generate-brand-assets.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "../..");
const args = new Map(process.argv.slice(2).map((arg) => {
  const [key, ...rest] = arg.split("=");
  return [key.replace(/^--/, ""), rest.join("=") || "true"];
}));

const profile = String(args.get("profile") || "release").toLowerCase();
const version = String(args.get("version") || "0.1.0.0");
const packageDir = resolve(root, args.get("package-dir") || `dist-desktop/windows/${profile}`);
const stageDir = resolve(root, args.get("stage-dir") || `dist-desktop/windows/${profile}-msix-stage`);
const output = resolve(root, args.get("output") || `dist-desktop/windows/${profile}/nova-browser-${version}.msix`);

function resolveArtifactPath(value, fallback) {
  const text = String(value || "");
  if (!text) return fallback;
  if (isAbsolute(text)) return text;
  const normalized = text.replaceAll("\\", "/");
  if (normalized.startsWith("dist-desktop/")) return resolve(root, text);
  return resolve(packageDir, text);
}

async function copyDir(source, target) {
  await mkdir(target, { recursive: true });
  const entries = await (await import("node:fs/promises")).readdir(source, { withFileTypes: true });
  for (const entry of entries) {
    const from = join(source, entry.name);
    const to = join(target, entry.name);
    if (entry.isDirectory()) await copyDir(from, to);
    else if (entry.isFile()) await copyFile(from, to);
  }
}

function findMakeAppx() {
  const candidates = [
    process.env.MAKEAPPX,
    "C:/Program Files (x86)/Windows Kits/10/bin/10.0.26100.0/x64/makeappx.exe",
    "C:/Program Files (x86)/Windows Kits/10/bin/10.0.19041.0/x64/makeappx.exe",
  ].filter(Boolean);
  return candidates.find((candidate) => existsSync(candidate)) || "makeappx.exe";
}

async function sha256(path) {
  return createHash("sha256").update(await readFile(path)).digest("hex").toUpperCase();
}

const manifest = JSON.parse((await readFile(join(packageDir, "build-manifest.json"), "utf8")).replace(/^\uFEFF/, ""));
const brand = await ensureNovaBrandAssets();
const executableName = `${brand.executable_name || brand.app_id}.exe`;
const binaryPath = resolveArtifactPath(manifest.binary, join(packageDir, "turing-nova.exe"));
const shellDir = resolveArtifactPath(manifest.shell_assets, join(packageDir, "shell"));
if (!existsSync(binaryPath)) throw new Error(`release binary is missing: ${binaryPath}`);
if (!existsSync(shellDir)) throw new Error(`release shell assets are missing: ${shellDir}`);

await rm(stageDir, { recursive: true, force: true });
await mkdir(join(stageDir, "Assets"), { recursive: true });
await copyFile(binaryPath, join(stageDir, executableName));
await copyDir(shellDir, join(stageDir, "shell"));
await copyFile(join(brand.outputDir, "nova-logo-44.png"), join(stageDir, "Assets", "Square44x44Logo.png"));
await copyFile(join(brand.outputDir, "nova-logo-150.png"), join(stageDir, "Assets", "Square150x150Logo.png"));
await copyFile(join(brand.outputDir, "nova-logo-50.png"), join(stageDir, "Assets", "StoreLogo.png"));
await copyFile(join(brand.outputDir, "nova-logo.ico"), join(stageDir, "Assets", "NovaBrowser.ico"));
await writeFile(join(stageDir, "AppxManifest.xml"), `<?xml version="1.0" encoding="utf-8"?>
<Package
  xmlns="http://schemas.microsoft.com/appx/manifest/foundation/windows10"
  xmlns:uap="http://schemas.microsoft.com/appx/manifest/uap/windows10"
  xmlns:rescap="http://schemas.microsoft.com/appx/manifest/foundation/windows10/restrictedcapabilities"
  IgnorableNamespaces="uap rescap">
  <Identity Name="${brand.windows_identity}" Publisher="${brand.publisher_subject}" Version="${version}" ProcessorArchitecture="x64" />
  <Properties>
    <DisplayName>${brand.product_name}</DisplayName>
    <PublisherDisplayName>${brand.publisher_display_name}</PublisherDisplayName>
    <Logo>Assets\\StoreLogo.png</Logo>
  </Properties>
  <Dependencies>
    <TargetDeviceFamily Name="Windows.Desktop" MinVersion="10.0.19041.0" MaxVersionTested="10.0.26100.0" />
  </Dependencies>
  <Resources>
    <Resource Language="en-us" />
  </Resources>
  <Applications>
    <Application Id="NovaBrowser" Executable="${executableName}" EntryPoint="Windows.FullTrustApplication">
      <uap:VisualElements DisplayName="${brand.product_name}" Description="${brand.description}" Square150x150Logo="Assets\\Square150x150Logo.png" Square44x44Logo="Assets\\Square44x44Logo.png" BackgroundColor="transparent" />
    </Application>
  </Applications>
  <Capabilities>
    <rescap:Capability Name="runFullTrust" />
  </Capabilities>
</Package>
`);

await rm(output, { force: true });
const makeappx = findMakeAppx();
const result = spawnSync(makeappx, ["pack", "/d", stageDir, "/p", output, "/o"], {
  cwd: root,
  encoding: "utf8",
  windowsHide: true,
});
if (result.status !== 0) {
  throw new Error(`makeappx failed with ${result.status}\n${result.stdout}\n${result.stderr}`);
}

const info = await stat(output);
console.log(JSON.stringify({
  output,
  kind: "msix",
  size_bytes: info.size,
  sha256: await sha256(output),
  makeappx,
}, null, 2));
