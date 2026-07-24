import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { chmod, copyFile, mkdir, readFile, rm, stat, writeFile } from "node:fs/promises";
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
const packageDir = resolve(root, args.get("package-dir") || `dist-desktop/macos/${profile}`);
const output = resolve(root, args.get("output") || `dist-desktop/macos/${profile}/Nova Browser.app`);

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

async function sha256(path) {
  return createHash("sha256").update(await readFile(path)).digest("hex").toUpperCase();
}

function xml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

const manifest = JSON.parse((await readFile(join(packageDir, "build-manifest.json"), "utf8")).replace(/^\uFEFF/, ""));
const brand = await ensureNovaBrandAssets();
const executableName = brand.executable_name || brand.app_id;
const binaryPath = resolveArtifactPath(manifest.binary, join(packageDir, "turing-nova"));
const shellDir = resolveArtifactPath(manifest.shell_assets, join(packageDir, "shell"));
if (!existsSync(binaryPath)) throw new Error(`release binary is missing: ${binaryPath}`);
if (!existsSync(shellDir)) throw new Error(`release shell assets are missing: ${shellDir}`);

const contentsDir = join(output, "Contents");
const macosDir = join(contentsDir, "MacOS");
const resourcesDir = join(contentsDir, "Resources");
await rm(output, { recursive: true, force: true });
await mkdir(macosDir, { recursive: true });
await mkdir(resourcesDir, { recursive: true });
await copyFile(binaryPath, join(macosDir, executableName));
await chmod(join(macosDir, executableName), 0o755);
await copyDir(shellDir, join(resourcesDir, "shell"));
await copyFile(join(brand.outputDir, "NovaBrowser.icns"), join(resourcesDir, "NovaBrowser.icns"));

await writeFile(join(contentsDir, "Info.plist"), `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleDevelopmentRegion</key>
  <string>en</string>
  <key>CFBundleDisplayName</key>
  <string>${xml(brand.product_name)}</string>
  <key>CFBundleExecutable</key>
  <string>${xml(executableName)}</string>
  <key>CFBundleIconFile</key>
  <string>NovaBrowser</string>
  <key>CFBundleIdentifier</key>
  <string>${xml(brand.bundle_identifier)}</string>
  <key>CFBundleName</key>
  <string>${xml(brand.product_name)}</string>
  <key>CFBundlePackageType</key>
  <string>APPL</string>
  <key>CFBundleShortVersionString</key>
  <string>0.1.0</string>
  <key>CFBundleVersion</key>
  <string>0.1.0</string>
  <key>LSMinimumSystemVersion</key>
  <string>13.0</string>
  <key>NSHighResolutionCapable</key>
  <true/>
</dict>
</plist>
`);

const icon = join(resourcesDir, "NovaBrowser.icns");
const info = await stat(icon);
console.log(JSON.stringify({
  output,
  kind: "macos-app",
  product: brand.product_name,
  bundle_identifier: brand.bundle_identifier,
  icon_size_bytes: info.size,
  icon_sha256: await sha256(icon),
}, null, 2));
